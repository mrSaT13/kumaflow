import { produce } from 'immer'
import clamp from 'lodash/clamp'
import merge from 'lodash/merge'

import { devtools, persist, subscribeWithSelector } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { shallow } from 'zustand/shallow'
import { createWithEqualityFn } from 'zustand/traditional'
import { behaviorTracker } from '@/service/behavior-tracker'
import { isArtistBanned } from '@/service/ban-filter'
import { markNonMusicTracks, noteBrainPlaybackEnd, noteBrainPlaybackSample, queueBrainEvent } from '@/service/brain-events'
import { endBrainRadioSession, getRadioSessionId } from '@/service/brain-wave-session'
import { wavePublish } from '@/service/brain-wave'
import { readLocalWaveSettings } from '@/service/wave-settings-local'
import { isWavePlaylistName } from '@/service/wave-identity'
import { cacheService } from '@/service/cache-service'
import {
  trackEvent,
  trackRepeatModeEnabled,
  trackSkipAfterHalf,
} from '@/service/ml-event-tracker'
import { moodDriftDetector } from '@/service/mood-drift-detector'
import { myWaveDiscoveryTracker } from '@/service/mywave-discoveries'
import { subsonic } from '@/service/subsonic'
import { timeAwareHistory } from '@/service/time-aware-history'
import { IPlayerContext, ISongList, LoopState } from '@/types/playerContext'
import { ISong } from '@/types/responses/song'
import { areSongListsEqual } from '@/utils/compareSongLists'
import { isDesktop } from '@/utils/desktop'
import { discordRpc } from '@/utils/discordRpc'
import { addNextSongList, shuffleSongList } from '@/utils/songListFunctions'
import { useAppStore } from './app.store'
import { idbStorage } from './idb'

const miniStores = {
  songlist: 'player_songlist',
}

/**
 * Стабильный «пустой трек» для selectCurrentSong. Один объект на модуль:
 * селекторы подписаны через shallow, и новый литерал на каждый вызов
 * ломал бы равенство. Контракт селектора — «всегда ISong», см. ниже.
 */
const EMPTY_SONG = {} as ISong

function getBrainContextFields(currentPlaylistName?: string | null, renderedPosition?: number) {
  const isWave = isWavePlaylistName(currentPlaylistName)
  const settingsSnapshot = readLocalWaveSettings()
  return {
    rendered_position: renderedPosition,
    context: currentPlaylistName ?? undefined,
    event_from: isWave ? 'my-wave' : 'player',
    settings_snapshot: Object.keys(settingsSnapshot).length
      ? ({ ...settingsSnapshot } as Record<string, unknown>)
      : undefined,
  }
}

const blurSettings = {
  min: 20,
  max: 100,
  step: 10,
}

export const usePlayerStore = createWithEqualityFn<IPlayerContext>()(
  subscribeWithSelector(
    persist(
      devtools(
        immer((set, get) => ({
          songlist: {
            shuffledList: [],
            originalList: [],
            originalSongIndex: 0,
            currentList: [],
            currentSongIndex: 0,
            radioList: [],
            podcastList: [],
            podcastListProgresses: [],
          },
          playerState: {
            isPlaying: false,
            loopState: LoopState.Off,
            isShuffleActive: false,
            isSongStarred: false,
            volume: 100,
            currentDuration: 0,
            mediaType: 'song',
            audioPlayerRef: null,
            mainDrawerState: false,
            queueState: false,
            lyricsState: false,
            currentPlaybackRate: 1,
            hasPrev: false,
            hasNext: false,
          },
          fullscreen: {
            isFullscreen: false,
            setIsFullscreen: (value) => {
              set((state) => {
                state.fullscreen.isFullscreen = value
              })
            },
            reset: () => {
              set((state) => {
                state.fullscreen.isFullscreen = false
              })
            },
          },
          playerProgress: {
            progress: 0,
          },
          settings: {
            privacy: {
              lrclib: {
                enabled: true,
                setEnabled(value) {
                  set((state) => {
                    state.settings.privacy.lrclib.enabled = value
                  })
                },
                customUrlEnabled: false,
                setCustomUrlEnabled(value) {
                  set((state) => {
                    state.settings.privacy.lrclib.customUrlEnabled = value
                  })
                },
                customUrl: 'https://lrclib.net',
                setCustomUrl(value) {
                  set((state) => {
                    state.settings.privacy.lrclib.customUrl = value
                  })
                },
              },
            },
            volume: {
              min: 0,
              max: 100,
              step: 1,
              wheelStep: 5,
            },
            fullscreen: {
              autoFullscreenEnabled: false,
              setAutoFullscreenEnabled: (value) => {
                set((state) => {
                  state.settings.fullscreen.autoFullscreenEnabled = value
                })
              },
            },
            lyrics: {
              preferSyncedLyrics: false,
              setPreferSyncedLyrics: (value) => {
                set((state) => {
                  state.settings.lyrics.preferSyncedLyrics = value
                })
              },
            },
            replayGain: {
              values: {
                enabled: false,
                type: 'track',
                preAmp: 0,
                error: false,
                defaultGain: -6,
              },
              actions: {
                setReplayGainEnabled: (value) => {
                  set((state) => {
                    state.settings.replayGain.values.enabled = value
                  })
                },
                setReplayGainType: (value) => {
                  set((state) => {
                    state.settings.replayGain.values.type = value
                  })
                },
                setReplayGainPreAmp: (value) => {
                  set((state) => {
                    state.settings.replayGain.values.preAmp = value
                  })
                },
                setReplayGainError: (value) => {
                  set((state) => {
                    state.settings.replayGain.values.error = value
                  })
                },
                setReplayGainDefaultGain: (value) => {
                  set((state) => {
                    state.settings.replayGain.values.defaultGain = value
                  })
                },
              },
            },
            colors: {
              currentSongColor: null,
              currentSongColorIntensity: 0.65,
              bigPlayer: {
                useSongColor: false,
                blur: {
                  value: 40,
                  settings: blurSettings,
                },
              },
              queue: {
                useSongColor: false,
              },
            },
          },
          actions: {
            setSongList: (
              songlist,
              index,
              shuffle = false,
              sharedTracksInfo?: Record<
                string,
                { accounts: string[]; totalPlays: number; songKey?: string }
              >,
              playlistName?: string,
            ) => {
              markNonMusicTracks(songlist)
              const { currentList, currentSongIndex } = get().songlist

              if (getRadioSessionId() && playlistName && !isWavePlaylistName(playlistName)) {
                endBrainRadioSession()
              }

              const listsAreEqual = areSongListsEqual(currentList, songlist)
              const songHasChanged = currentSongIndex !== index

              if (!listsAreEqual || (listsAreEqual && songHasChanged)) {
                get().actions.resetProgress()
              }

              if (listsAreEqual && songHasChanged && !shuffle) {
                set((state) => {
                  state.playerState.isPlaying = true
                  state.songlist.currentSongIndex = index
                  // Раньше playlistName здесь молча терялся: список тот же,
                  // меняем только индекс — и шапка с фуллскрином продолжали
                  // показывать имя прошлого плейлиста. Именно этот путь и
                  // срабатывал на втором нажатии «Радио по артисту»: список
                  // совпадает байт-в-байт (скоринг в мозге детерминирован
                  // через jitter_seed), из-за чего капсула на главной
                  // оставалась «Моя коллекция».
                  if (playlistName) {
                    state.songlist.currentPlaylistName = playlistName
                  }
                })
                return
              }

              set((state) => {
                state.songlist.originalList = songlist
                state.songlist.originalSongIndex = index
                state.playerState.mediaType = 'song'
                state.songlist.radioList = []
                state.songlist.podcastList = []
                state.songlist.sharedTracksInfo = sharedTracksInfo
                state.songlist.currentPlaylistName = playlistName
              })

              if (shuffle) {
                const shuffledList = shuffleSongList(songlist, index, true)

                set((state) => {
                  state.songlist.shuffledList = shuffledList
                  state.songlist.currentList = shuffledList
                  state.songlist.currentSongIndex = 0
                  state.playerState.isShuffleActive = true
                  state.playerState.isPlaying = true
                })
              } else {
                set((state) => {
                  state.songlist.currentList = songlist
                  state.songlist.currentSongIndex = index
                  state.playerState.isShuffleActive = false
                  state.playerState.isPlaying = true
                })
              }
            },
            playSong: (song) => {
              markNonMusicTracks([song as any])
              const { isPlaying } = get().playerState
              const songIsAlreadyPlaying = get().actions.checkActiveSong(
                song.id,
              )

              // Логируем начало воспроизведения
              behaviorTracker.logEvent({
                trackId: song.id,
                action: 'play',
                position: 0,
              })

              // === MOOD DRIFT: Положительное взаимодействие сбрасывает счётчик пропусков ===
              moodDriftDetector.logPositiveInteraction(song.id)

              // === TIME-AWARE: Логируем прослушивание ===
              timeAwareHistory.logPlay(song.id)

              // === MY WAVE DISCOVERIES: Если играет из Моей волны — логируем артиста ===
              // Поле называется currentPlaylistName; currentListName в ISongList нет,
              // поэтому проверка «играет из Моей волны» всегда давала false.
              const { currentPlaylistName } = get().songlist
              const isMyWave =
                currentPlaylistName?.toLowerCase().includes('моя волна') ||
                currentPlaylistName?.toLowerCase().includes('mywave') ||
                currentPlaylistName?.toLowerCase().includes('my wave')

              if (isMyWave && (song.artistId || song.artist)) {
                const artistId = song.artistId || song.artist
                const artistName = song.artist || 'Unknown'
                myWaveDiscoveryTracker.logArtistHeard(
                  artistId,
                  artistName,
                  undefined,
                )
              }

              if (songIsAlreadyPlaying && !isPlaying) {
                set((state) => {
                  state.playerState.isPlaying = true
                })
              } else {
                get().actions.resetProgress()
                set((state) => {
                  state.playerState.mediaType = 'song'
                  state.songlist.currentList = [song]
                  state.songlist.currentSongIndex = 0
                  state.playerState.isShuffleActive = false
                  state.playerState.isPlaying = true
                  state.songlist.radioList = []
                  state.songlist.podcastList = []
                })
              }
            },
            setNextOnQueue: (list) => {
              const { currentList, currentSongIndex, originalList } =
                get().songlist
              const currentSong = selectCurrentSong(get())

              const currentListIds = new Set(currentList.map((song) => song.id))
              const uniqueList = list.filter(
                (song) => !currentListIds.has(song.id),
              )

              const newCurrentList = addNextSongList(
                currentSongIndex,
                currentList,
                uniqueList,
              )

              const indexOnOriginalList = originalList.findIndex(
                (song) => song.id === currentSong.id,
              )
              const newOriginalList = addNextSongList(
                indexOnOriginalList,
                originalList,
                uniqueList,
              )

              set((state) => {
                state.songlist.currentList = newCurrentList
                state.songlist.originalList = newOriginalList
              })

              const { isPlaying } = get().playerState

              if (!isPlaying) {
                get().actions.setPlayingState(true)
              }
            },
            setQueueTail: (list) => {
              const { currentList, currentSongIndex, originalList } =
                get().songlist

              // Ничего играть нечего — оставляем как есть, чтобы не обнулять
              // очередь у плейлиста из одного трека.
              if (currentSongIndex < 0 || currentList.length <= 1) return

              const head = currentList.slice(0, currentSongIndex + 1)
              const seen = new Set(head.map((s) => s.id))
              const tail = (list || []).filter((s) => !seen.has(s.id))
              const newCurrentList = [...head, ...tail]

              // originalList индексируется своей точкой; синхронизируем по id,
              // иначе после морфа originalSongIndex уедет и восстановление
              // позиции при перезапуске встанет не туда.
              const headIds = new Set(head.map((s) => s.id))
              const newOriginalList = [
                ...originalList.filter((s) => headIds.has(s.id)),
                ...originalList.filter((s) => !headIds.has(s.id)),
                ...tail,
              ]
              const newOriginalIndex = Math.max(
                0,
                newOriginalList.findIndex(
                  (s) => s.id === currentList[currentSongIndex].id,
                ),
              )

              set((state) => {
                state.songlist.currentList = newCurrentList
                state.songlist.originalList = newOriginalList
                state.songlist.currentSongIndex = currentSongIndex
                state.songlist.originalSongIndex = newOriginalIndex
              })

              const { isPlaying } = get().playerState
              if (!isPlaying) {
                get().actions.setPlayingState(true)
              }
            },
            setLastOnQueue: (list) => {
              const { currentList, originalList } = get().songlist

              const currentListIds = new Set(currentList.map((song) => song.id))
              const uniqueList = list.filter(
                (song) => !currentListIds.has(song.id),
              )

              const newCurrentList = [...currentList, ...uniqueList]
              const newOriginalList = [...originalList, ...uniqueList]

              set((state) => {
                state.songlist.currentList = newCurrentList
                state.songlist.originalList = newOriginalList
              })

              const { isPlaying } = get().playerState

              if (!isPlaying) {
                get().actions.setPlayingState(true)
              }
            },
            setPlayRadio: (list, index) => {
              const { mediaType } = get().playerState
              const { radioList, currentSongIndex } = get().songlist

              if (
                mediaType === 'radio' &&
                radioList.length > 0 &&
                list[index].id === radioList[currentSongIndex].id
              ) {
                set((state) => {
                  state.playerState.isPlaying = true
                })
                return
              }

              get().actions.clearPlayerState()
              set((state) => {
                state.playerState.mediaType = 'radio'
                state.songlist.radioList = list
                state.songlist.currentSongIndex = index
                state.playerState.isPlaying = true
              })
            },
            setPlayPodcast: (list, index, progress) => {
              markNonMusicTracks(list.map((e: any) => ({ ...e, isPodcast: true })))
              const { mediaType } = get().playerState
              const { podcastList, currentSongIndex } = get().songlist

              if (
                mediaType === 'podcast' &&
                podcastList.length > 0 &&
                list[index].id === podcastList[currentSongIndex].id
              ) {
                set((state) => {
                  state.playerState.isPlaying = true
                })
                return
              }

              get().actions.clearPlayerState()
              set((state) => {
                state.playerState.mediaType = 'podcast'
                state.songlist.podcastList = list
                state.songlist.currentSongIndex = index
                state.playerState.isPlaying = true
                state.songlist.podcastListProgresses[index] = progress
              })
            },
            setUpdatePodcastProgress: (progress) => {
              const { mediaType } = get().playerState
              if (mediaType !== 'podcast') return

              const { currentSongIndex } = get().songlist

              set((state) => {
                state.songlist.podcastListProgresses[currentSongIndex] =
                  progress
              })
            },
            getCurrentPodcastProgress: () => {
              const { mediaType } = get().playerState
              if (mediaType !== 'podcast') return 0

              const { podcastListProgresses, currentSongIndex } = get().songlist

              return podcastListProgresses[currentSongIndex] ?? 0
            },
            setNextPodcast: (episode, progress) => {
              markNonMusicTracks([{ ...(episode as any), isPodcast: true }])
              const { podcastList, currentSongIndex } = get().songlist

              const currentListIds = new Set(
                podcastList.map((episode) => episode.id),
              )
              if (currentListIds.has(episode.id)) {
                return
              }

              const newPodcastList = addNextSongList(
                currentSongIndex,
                podcastList,
                [episode],
              )

              const nextIndex = currentSongIndex + 1

              set((state) => {
                state.songlist.podcastList = newPodcastList
                state.playerState.mediaType = 'podcast'
                state.songlist.podcastListProgresses[nextIndex] = progress
              })

              const { isPlaying } = get().playerState

              if (!isPlaying) {
                get().actions.setPlayingState(true)
              }
            },
            setLastPodcast: (episode, progress) => {
              markNonMusicTracks([{ ...(episode as any), isPodcast: true }])
              const { podcastList } = get().songlist

              const currentListIds = new Set(
                podcastList.map((episode) => episode.id),
              )
              if (currentListIds.has(episode.id)) {
                return
              }

              const newPodcastList = [...podcastList, episode]

              const lastIndex = newPodcastList.length - 1

              set((state) => {
                state.songlist.podcastList = newPodcastList
                state.playerState.mediaType = 'podcast'
                state.songlist.podcastListProgresses[lastIndex] = progress
              })

              const { isPlaying } = get().playerState

              if (!isPlaying) {
                get().actions.setPlayingState(true)
              }
            },
            setPlayingState: (status) => {
              set((state) => {
                state.playerState.isPlaying = status
              })
            },
            togglePlayPause: () => {
              set((state) => {
                state.playerState.isPlaying = !state.playerState.isPlaying
              })
            },
            toggleLoop: () => {
              const { loopState } = get().playerState

              // Cycles to the next state
              const newState =
                (loopState + 1) % (Object.keys(LoopState).length / 2)

              set((state) => {
                state.playerState.loopState = newState
              })

              // Трекаем событие repeat mode
              const modeMap = { 0: 'none', 1: 'track', 2: 'playlist' } as const
              trackRepeatModeEnabled(
                modeMap[newState as keyof typeof modeMap] || 'none',
              )
            },
            toggleShuffle: () => {
              const { isShuffleActive } = get().playerState
              // currentSongIndex ниже перечитывается в ветке shuffle
              const { currentList } = get().songlist

              const listLength = currentList.length
              if (listLength <= 1) return

              if (isShuffleActive) {
                const currentSongId = selectCurrentSong(get()).id
                const index = get().songlist.originalList.findIndex(
                  (song) => song.id === currentSongId,
                )

                set((state) => {
                  state.songlist.currentList = state.songlist.originalList
                  state.songlist.currentSongIndex = index >= 0 ? index : 0
                  state.playerState.isShuffleActive = false
                })
              } else {
                const { currentList, currentSongIndex } = get().songlist
                const songListToShuffle = currentList.slice(currentSongIndex)
                const shuffledList = shuffleSongList(songListToShuffle, 0)

                set((state) => {
                  state.songlist.shuffledList = shuffledList
                  state.songlist.currentList = shuffledList
                  state.songlist.currentSongIndex = 0
                  state.playerState.isShuffleActive = true
                })
              }
            },
            playNextSong: () => {
              const { loopState } = get().playerState
              const currentSong = selectCurrentSong(get())
              const { hasNextSong, resetProgress, playFirstSongInQueue } =
                get().actions

              // Проверяем был ли скип после 50% трека
              const audio = get().playerState.audioPlayerRef
              if (audio && currentSong?.id) {
                const progress = (audio.currentTime / audio.duration) * 100
                if (progress > 50 && progress < 95) {
                  // Скип после 50% но не в конце трека
                  trackSkipAfterHalf(currentSong.id, progress)
                  console.log(
                    '[ML] Skip after half detected:',
                    currentSong.title,
                    `${progress.toFixed(1)}%`,
                  )

                  // Логируем пропуск трека
                  behaviorTracker.logEvent({
                    trackId: currentSong.id,
                    action: 'skip',
                    position: Math.floor(audio.currentTime),
                  })

                  // === MOOD DRIFT: Логируем пропуск для определения смены настроения ===
                  moodDriftDetector.logSkip(currentSong.id, currentSong)
                }

                // === BRAIN 1.6.2: любой ручной next = skip с position_sec ===
                // (вне 50-95% гарда: скип на 20% мозгу тоже важен)
                const currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0
                const trackDuration = Number.isFinite(audio.duration) && audio.duration > 0
                  ? audio.duration
                  : currentSong.duration || undefined
                const renderedPosition = get().songlist.currentSongIndex
                const brainContext = getBrainContextFields(get().songlist.currentPlaylistName, renderedPosition)
                noteBrainPlaybackSample({
                  trackId: currentSong.id,
                  currentTime,
                  duration: trackDuration,
                  paused: false,
                  seeking: false,
                })
                queueBrainEvent({
                  track_id: currentSong.id,
                  artist_name: currentSong.artist || undefined,
                  genre: currentSong.genre || undefined,
                  action: 'skip',
                  position_sec: Math.floor(currentTime),
                  end_position_sec: currentTime,
                  track_duration_sec: trackDuration,
                  reason: getRadioSessionId() ? 'skip' : 'manual_next',
                  change_reason: 'skip',
                  ...brainContext,
                })
                if (currentTime < 30) {
                  queueBrainEvent({
                    track_id: currentSong.id,
                    artist_name: currentSong.artist || undefined,
                    genre: currentSong.genre || undefined,
                    action: 'abandon',
                    position_sec: Math.floor(currentTime),
                    end_position_sec: currentTime,
                    track_duration_sec: trackDuration,
                    reason: 'early_exit',
                    change_reason: 'abandon',
                    ...brainContext,
                  })
                  // Потрековый счётчик abandon для мозга (dynamic import —
                  // ml.store тянет player.store, статик даст цикл)
                  const abandonedId = currentSong.id
                  void import('./ml.store').then((m) => {
                    try {
                      m.useMLStore.getState().incrementAbandonCount(abandonedId)
                    } catch {
                      /* best-effort */
                    }
                  })
                }
              }

              if (hasNextSong()) {
                resetProgress()
                set((state) => {
                  state.songlist.currentSongIndex += 1
                })
              } else if (loopState === LoopState.All) {
                resetProgress()
                playFirstSongInQueue()
              }
            },
            playPrevSong: () => {
              if (get().actions.hasPrevSong()) {
                get().actions.resetProgress()
                set((state) => {
                  state.songlist.currentSongIndex -= 1
                })
              }
            },
            clearPlayerState: () => {
              endBrainRadioSession()
              set((state) => {
                state.songlist.originalList = []
                state.songlist.shuffledList = []
                state.songlist.currentList = []
                state.songlist.radioList = []
                state.songlist.podcastList = []
                state.songlist.podcastListProgresses = []
                state.songlist.originalSongIndex = 0
                state.songlist.currentSongIndex = 0
                state.playerState.mediaType = 'song'
                state.playerState.isPlaying = false
                state.playerState.loopState = LoopState.Off
                state.playerState.isShuffleActive = false
                state.playerState.mainDrawerState = false
                state.playerState.queueState = false
                state.playerState.lyricsState = false
                state.playerState.currentDuration = 0
                state.playerState.audioPlayerRef = null
                state.settings.colors.currentSongColor = null
              })
            },
            resetProgress: () => {
              set((state) => {
                state.playerProgress.progress = 0
              })
            },
            setProgress: (progress) => {
              set((state) => {
                state.playerProgress.progress = progress
              })
            },
            setVolume: (volume) => {
              set((state) => {
                state.playerState.volume = volume
              })
            },
            handleVolumeWheel: (isScrollingDown) => {
              const { min, max, wheelStep } = get().settings.volume
              const { volume } = get().playerState

              if (isScrollingDown && volume === min) return
              if (!isScrollingDown && volume === max) return

              const volumeAdjustment = isScrollingDown ? -wheelStep : wheelStep
              const adjustedVolume = volume + volumeAdjustment
              const finalVolume = clamp(adjustedVolume, min, max)

              set((state) => {
                state.playerState.volume = finalVolume
              })
            },
            setCurrentDuration: (duration) => {
              set((state) => {
                state.playerState.currentDuration = duration
              })
            },
            hasNextSong: () => {
              const { mediaType } = get().playerState
              const { currentList, currentSongIndex, radioList, podcastList } =
                get().songlist

              const nextIndex = currentSongIndex + 1

              if (mediaType === 'song') {
                return nextIndex < currentList.length
              }
              if (mediaType === 'radio') {
                return nextIndex < radioList.length
              }
              if (mediaType === 'podcast') {
                return nextIndex < podcastList.length
              }

              return false
            },
            hasPrevSong: () => {
              const { currentSongIndex } = get().songlist
              return currentSongIndex > 0
            },
            isPlayingOneSong: () => {
              const { currentList } = get().songlist
              return currentList.length === 1
            },
            checkActiveSong: (id: string) => {
              const currentSong = selectCurrentSong(get())
              if (currentSong) {
                return id === currentSong.id
              } else {
                return false
              }
            },
            checkIsSongStarred: () => {
              const { currentList, currentSongIndex } = get().songlist
              const { mediaType } = get().playerState
              const song = currentList[currentSongIndex]

              if (mediaType === 'song' && song) {
                const isStarred = typeof song.starred === 'string'

                set((state) => {
                  state.playerState.isSongStarred = isStarred
                })
              } else {
                set((state) => {
                  state.playerState.isSongStarred = false
                })
              }
            },
            starSongInQueue: (id) => {
              const { currentList } = get().songlist
              const { mediaType } = get().playerState

              if (currentList.length === 0 && mediaType !== 'song') return

              const songIndex = currentList.findIndex((song) => song.id === id)
              if (songIndex === -1) return

              const songList = [...currentList]
              const isSongStarred =
                typeof songList[songIndex].starred === 'string'

              songList[songIndex] = {
                ...songList[songIndex],
                starred: isSongStarred ? undefined : new Date().toISOString(),
              }

              set((state) => {
                state.songlist.currentList = songList
              })
            },
            starCurrentSong: async () => {
              // currentSongIndex/originalList/shuffledList намеренно НЕ берём
              // здесь: после await они уже неактуальны, список перечитывается
              // внизу заново.
              const { currentList } = get().songlist
              const { mediaType } = get().playerState

              if (currentList.length === 0 && mediaType !== 'song') return

              const { id, starred } = selectCurrentSong(get())
              const isSongStarred = typeof starred === 'string'

              // Если лайкаем - отслеживаем для ML и кэшируем
              if (!isSongStarred) {
                // ML Event Tracking для автодиджея
                trackEvent('first_like', { songId: id })

                // Проверяем настройку автосохранения
                const appState = useAppStore.getState()
                const autoCacheEnabled = appState.pages.autoCacheStarred

                if (autoCacheEnabled) {
                  // Кэшируем в фоне без ожидания
                  cacheService
                    .cacheAudioFile(id)
                    .then((success) => {
                      if (success) {
                        console.log(
                          '[PlayerStore] Song cached successfully:',
                          id,
                        )
                      }
                    })
                    .catch((err) => {
                      console.error(
                        '[PlayerStore] Failed to cache liked song:',
                        err,
                      )
                    })
                }
              }

              await subsonic.star.handleStarItem({
                id,
                starred: isSongStarred,
              })

              // Явная оценка — в мозг. Сервер (taste.py) создаёт Favorite и
              // закрывает «показ» в метриках рекомендаций, поэтому статистика
              // «лайк с волны» перестаёт быть вечным нулём. Отправляем после
              // сетевого вызова: к этому моменту id уже проверен сервером.
              if (!isSongStarred) {
                const currentSong = selectCurrentSong(get())
                const audio = get().playerState.audioPlayerRef
                const currentTime = audio && Number.isFinite(audio.currentTime)
                  ? audio.currentTime
                  : get().playerProgress.progress || 0
                const trackDuration = audio && Number.isFinite(audio.duration) && audio.duration > 0
                  ? audio.duration
                  : currentSong?.duration || undefined
                queueBrainEvent({
                  track_id: id,
                  artist_name: currentSong?.artist || undefined,
                  genre: currentSong?.genre || undefined,
                  action: 'like',
                  position_sec: Math.floor(currentTime),
                  end_position_sec: currentTime,
                  track_duration_sec: trackDuration,
                  reason: 'like',
                  change_reason: 'like',
                  ...getBrainContextFields(
                    get().songlist.currentPlaylistName,
                    get().songlist.currentSongIndex,
                  ),
                })
              }

              const newStarred = isSongStarred
                ? undefined
                : new Date().toISOString()

              // Перечитываем стор ПОСЛЕ await. Снимок, взятый до сетевого
              // запроса, успевает устареть: пока шёл /star, очередь могли
              // изменить (авто-DJ продлил её, сменился трек, пришло handoff).
              // Запись старого currentList затирала эти изменения.
              const fresh = get().songlist
              const freshList = [...fresh.currentList]
              const freshIndex = fresh.currentSongIndex

              // currentSongIndex мог уехать вперёд, пока шёл запрос.
              const indexToPatch =
                freshList[freshIndex]?.id === id
                  ? freshIndex
                  : freshList.findIndex((song) => song.id === id)

              if (indexToPatch !== -1) {
                freshList[indexToPatch] = {
                  ...freshList[indexToPatch],
                  starred: newStarred,
                }
              }

              const newOriginalList = fresh.originalList.map((song) =>
                song.id === id ? { ...song, starred: newStarred } : song,
              )
              const newShuffledList = fresh.shuffledList.map((song) =>
                song.id === id ? { ...song, starred: newStarred } : song,
              )

              set((state) => {
                state.songlist.currentList = freshList
                state.songlist.originalList = newOriginalList
                state.songlist.shuffledList = newShuffledList
              })
            },
            setPlaybackRate: (value) => {
              set((state) => {
                state.playerState.currentPlaybackRate = value
              })
            },
            setAudioPlayerRef: (audioPlayer) => {
              set(
                produce((state: IPlayerContext) => {
                  state.playerState.audioPlayerRef = audioPlayer
                }),
              )
            },
            removeSongFromQueue: (id) => {
              console.log(
                '[PlayerStore] removeSongFromQueue called with id:',
                id,
              )
              const {
                currentList,
                originalList,
                shuffledList,
                currentSongIndex,
                originalSongIndex,
              } = get().songlist

              // Get the removed song index to adjust the current one.
              const removedSongIndex = currentList.findIndex(
                (song) => song.id === id,
              )
              console.log('[PlayerStore] removedSongIndex:', removedSongIndex)

              const newCurrentList = currentList.filter(
                (song) => song.id !== id,
              )
              console.log(
                '[PlayerStore] newCurrentList length:',
                newCurrentList.length,
                'was:',
                currentList.length,
              )

              // Clear player state if list is empty
              if (newCurrentList.length === 0) {
                get().actions.clearPlayerState()
                return
              }

              // In case of removing current song, resets the progress
              if (removedSongIndex === currentSongIndex) {
                get().actions.resetProgress()
              }

              const newOriginalList = originalList.filter(
                (song) => song && song.id !== id,
              )
              const newShuffledList = shuffledList.filter(
                (song) => song && song.id !== id,
              )

              // Update index to fit new current list
              const updatedCurrentIndex = Math.min(
                currentSongIndex -
                  (removedSongIndex < currentSongIndex ? 1 : 0),
                newCurrentList.length - 1,
              )

              // Update original index
              const removedOriginalIndex = originalList.findIndex(
                (song) => song.id === id,
              )
              const updatedOriginalIndex = Math.min(
                originalSongIndex -
                  (removedOriginalIndex < originalSongIndex ? 1 : 0),
                newOriginalList.length - 1,
              )

              set((state) => {
                state.songlist.currentList = newCurrentList
                state.songlist.originalList = newOriginalList
                state.songlist.shuffledList = newShuffledList
                state.songlist.currentSongIndex = updatedCurrentIndex
                state.songlist.originalSongIndex = updatedOriginalIndex
              })
            },
            purgeArtistFromQueue: (bannedArtists) => {
              if (!bannedArtists || bannedArtists.length === 0) return

              const { currentList, originalList, shuffledList, currentSongIndex } =
                get().songlist
              if (currentSongIndex < 0 || currentList.length === 0) return

              // Текущий трек доигрываем до конца: индекс currentList не трогаем.
              const currentSongId = currentList[currentSongIndex]?.id
              const isBanned = (s: ISong) =>
                isArtistBanned(s.artistId, s.artist, bannedArtists)

              // В currentList режем только хвост — все позиции <= текущей
              // остаются нетронутыми, поэтому currentSongIndex валиден.
              const newCurrentList = currentList.filter(
                (s, i) => i <= currentSongIndex || s.id === currentSongId || !isBanned(s),
              )
              // original/shuffle индексируем по id текущего трека (как в setQueueTail).
              const newOriginalList = originalList.filter(
                (s) => s?.id === currentSongId || !isBanned(s),
              )
              const newShuffledList = shuffledList.filter(
                (s) => s?.id === currentSongId || !isBanned(s),
              )
              const newOriginalIndex = Math.max(
                0,
                newOriginalList.findIndex((s) => s.id === currentSongId),
              )

              set((state) => {
                state.songlist.currentList = newCurrentList
                state.songlist.originalList = newOriginalList
                state.songlist.shuffledList = newShuffledList
                state.songlist.originalSongIndex = newOriginalIndex
                // state.songlist.currentSongIndex намеренно не меняем.
              })
            },
            moveSongInQueue: (fromIndex: number, toIndex: number) => {
              // Перемещение трогает только currentList — оригинальный и
              // перемешанный списки остаются как есть (см. комментарий ниже).
              const { currentList, currentSongIndex } = get().songlist

              // Находим перемещаемый трек
              const movedSong = currentList[fromIndex]
              if (!movedSong) return

              // Перемещаем только в currentList
              const newCurrentList = [...currentList]
              const [removed] = newCurrentList.splice(fromIndex, 1)
              newCurrentList.splice(toIndex, 0, removed)

              // Обновляем индекс текущего трека если он переместился
              let newCurrentIndex = currentSongIndex
              if (fromIndex === currentSongIndex) {
                newCurrentIndex = toIndex
              } else if (
                fromIndex < currentSongIndex &&
                toIndex >= currentSongIndex
              ) {
                newCurrentIndex--
              } else if (
                fromIndex > currentSongIndex &&
                toIndex <= currentSongIndex
              ) {
                newCurrentIndex++
              }

              set((state) => {
                state.songlist.currentList = newCurrentList
                state.songlist.currentSongIndex = newCurrentIndex
              })
            },
            setMainDrawerState: (status) => {
              set((state) => {
                state.playerState.mainDrawerState = status
              })
            },
            setQueueState: (status) => {
              set((state) => {
                state.playerState.queueState = status
              })
            },
            toggleQueueAction: () => {
              const { mainDrawerState, lyricsState, queueState } =
                get().playerState
              const {
                toggleQueueAndLyrics,
                setQueueState,
                setMainDrawerState,
              } = get().actions

              if (mainDrawerState && lyricsState) {
                toggleQueueAndLyrics()
              } else {
                setQueueState(!queueState)
                setMainDrawerState(!mainDrawerState)
              }
            },
            setLyricsState: (status) => {
              set((state) => {
                state.playerState.lyricsState = status
              })
            },
            toggleLyricsAction: () => {
              const { mainDrawerState, lyricsState, queueState } =
                get().playerState
              const {
                toggleQueueAndLyrics,
                setLyricsState,
                setMainDrawerState,
              } = get().actions

              if (mainDrawerState && queueState) {
                toggleQueueAndLyrics()
              } else {
                setLyricsState(!lyricsState)
                setMainDrawerState(!mainDrawerState)
              }
            },
            toggleQueueAndLyrics: () => {
              const { queueState, lyricsState } = get().playerState

              set((state) => {
                state.playerState.queueState = !queueState
                state.playerState.lyricsState = !lyricsState
              })
            },
            closeDrawer: () => {
              set((state) => {
                state.playerState.mainDrawerState = false
                state.playerState.queueState = false
                state.playerState.lyricsState = false
              })
            },
            playFirstSongInQueue: () => {
              set((state) => {
                state.songlist.currentSongIndex = 0
              })
            },
            handleSongEnded: async () => {
              const { loopState } = get().playerState
              const currentSong = selectCurrentSong(get())
              const {
                hasNextSong,
                playNextSong,
                setPlayingState,
                resetProgress,
              } = get().actions

              // Логируем завершение трека
              if (currentSong?.id) {
                behaviorTracker.logEvent({
                  trackId: currentSong.id,
                  action: 'complete',
                  position: currentSong.duration || 0,
                })

                // === BRAIN 1.6.2: complete + живая очередь ===
                const audio = get().playerState.audioPlayerRef
                const audioDuration = audio && Number.isFinite(audio.duration) && audio.duration > 0
                  ? audio.duration
                  : currentSong.duration || 0
                const currentTime = audio && Number.isFinite(audio.currentTime)
                  ? audio.currentTime
                  : audioDuration
                noteBrainPlaybackEnd({
                  trackId: currentSong.id,
                  currentTime,
                  duration: audioDuration,
                  paused: true,
                  seeking: false,
                })
                queueBrainEvent({
                  track_id: currentSong.id,
                  artist_name: currentSong.artist || undefined,
                  genre: currentSong.genre || undefined,
                  action: 'complete',
                  position_sec: Math.floor(currentSong.duration || audioDuration || 0),
                  end_position_sec: currentTime || audioDuration,
                  track_duration_sec: audioDuration || undefined,
                  reason: getRadioSessionId() ? 'trackFinished' : 'complete',
                  change_reason: 'complete',
                  ...getBrainContextFields(
                    get().songlist.currentPlaylistName,
                    get().songlist.currentSongIndex,
                  ),
                })
                try {
                  const q = get().songlist.currentList ?? []
                  const idx = get().songlist.currentSongIndex ?? 0
                  wavePublish(
                    q.map((s) => s.id).filter(Boolean),
                    currentSong.id,
                  )
                  void idx
                } catch {
                  /* best-effort */
                }

                // === MOOD DRIFT: Завершение трека - положительное взаимодействие ===
                moodDriftDetector.logPositiveInteraction(currentSong.id)

                // === TIME-AWARE: Логируем завершение прослушивания ===
                timeAwareHistory.logPlay(currentSong.id)
              }

              const runPendingWaveApply = async () => {
                const m = await import('@/service/wave-pending-apply')
                await m.runPendingWaveApply()
              }

              if (loopState === LoopState.One) {
                await runPendingWaveApply()
                // Повтор одного трека — перезапускаем с начала
                resetProgress()
                setPlayingState(true)
                // === BRAIN 1.6.2: replay ===
                if (currentSong?.id) {
                  const replayAudio = get().playerState.audioPlayerRef
                  queueBrainEvent({
                    track_id: currentSong.id,
                    artist_name: currentSong.artist || undefined,
                    genre: currentSong.genre || undefined,
                    action: 'replay',
                    position_sec: 0,
                    end_position_sec: replayAudio && Number.isFinite(replayAudio.currentTime)
                      ? replayAudio.currentTime
                      : currentSong.duration || undefined,
                    track_duration_sec: replayAudio && Number.isFinite(replayAudio.duration) && replayAudio.duration > 0
                      ? replayAudio.duration
                      : currentSong.duration || undefined,
                    reason: 'replay',
                    change_reason: 'replay',
                    ...getBrainContextFields(
                      get().songlist.currentPlaylistName,
                      get().songlist.currentSongIndex,
                    ),
                  })
                }
              } else {
                await runPendingWaveApply()
                if (hasNextSong() || loopState === LoopState.All) {
                  playNextSong()
                  setPlayingState(true)
                } else {
                  // Конец плейлиста — останавливаем, но НЕ стираем очередь
                  setPlayingState(false)
                }
              }
            },
            getCurrentProgress: () => {
              return get().playerProgress.progress
            },
            updateQueueChecks: () => {
              const { hasPrevSong, hasNextSong } = get().actions

              set((state) => {
                state.playerState.hasPrev = hasPrevSong()
                state.playerState.hasNext = hasNextSong()
              })
            },
            resetConfig: () => {
              set((state) => {
                state.settings.colors.queue.useSongColor = false
                state.settings.colors.bigPlayer.useSongColor = false
                state.settings.colors.bigPlayer.blur.value = 40
                state.settings.colors.bigPlayer.blur.settings = blurSettings
                state.settings.colors.currentSongColorIntensity = 0.65
                state.settings.fullscreen.autoFullscreenEnabled = false
                state.settings.lyrics.preferSyncedLyrics = false
                state.settings.replayGain.values = {
                  enabled: false,
                  type: 'track',
                  preAmp: 0,
                  error: false,
                  defaultGain: -6,
                }
              })
            },
            setCurrentSongColor: (value) => {
              set((state) => {
                state.settings.colors.currentSongColor = value
              })
            },
            setCurrentSongIntensity: (value) => {
              set((state) => {
                state.settings.colors.currentSongColorIntensity = value
              })
            },
            setUseSongColorOnQueue: (value) => {
              set((state) => {
                state.settings.colors.queue.useSongColor = value
              })
            },
            setUseSongColorOnBigPlayer: (value) => {
              set((state) => {
                state.settings.colors.bigPlayer.useSongColor = value
              })
            },
            setBigPlayerBlurValue: (value) => {
              set((state) => {
                state.settings.colors.bigPlayer.blur.value = value
              })
            },
          },
        })),
        { name: 'player_store' },
      ),
      {
        name: 'player_store',
        version: 1,
        merge: (persistedState, currentState) => {
          let merged = merge(currentState, persistedState)

          idbStorage.getItem<ISongList>(miniStores.songlist, (value) => {
            if (!value) return

            // Старые снимки лежат с полем songlist.currentSong. Поле удалено —
            // источник правды один (selectCurrentSong). Выкидываем его, иначе
            // из IndexedDB оно вернётся в стор мёртвым грузом.
            const songlist = { ...value } as ISongList & { currentSong?: ISong }
            delete songlist.currentSong

            const newState = {
              songlist,
            }

            merged = merge(merged, newState)
          })

          return merged
        },
        partialize: (state) => {
          const {
            isPlaying,
            audioPlayerRef,
            mainDrawerState,
            queueState,
            lyricsState,
            ...restPlayerState
          } = state.playerState
          // blur лежит в colors.bigPlayer, а не в colors — раньше здесь
          // деструктурировали colors.blur, которого в IColorsSettings нет.
          const restColors = state.settings.colors
          const { blur: bigPlayerBlur, ...restBigPlayer } =
            state.settings.colors.bigPlayer
          const { actions, songlist, ...rest } = state
          return {
            ...rest,
            playerState: restPlayerState,
            settings: {
              ...state.settings,
              colors: {
                ...restColors,
                bigPlayer: restBigPlayer,
              },
            },
          }
        },
      },
    ),
  ),
  shallow,
)

usePlayerStore.subscribe(
  (state) => [state.songlist],
  ([songlist]) => {
    idbStorage.setItem(miniStores.songlist, songlist)
  },
  {
    equalityFn: shallow,
  },
)

usePlayerStore.subscribe(
  (state) => [state.songlist.currentList, state.songlist.currentSongIndex],
  () => {
    const playerStore = usePlayerStore.getState()
    const { mediaType } = playerStore.playerState
    if (mediaType === 'radio' || mediaType === 'podcast') return

    playerStore.actions.checkIsSongStarred()

    const { currentList } = playerStore.songlist
    const { progress } = playerStore.playerProgress

    const isSonglistEmpty = currentList.length === 0

    if (isSonglistEmpty) {
      playerStore.fullscreen.reset()
    }

    if (isSonglistEmpty && progress > 0) {
      playerStore.actions.resetProgress()
    }
  },
  {
    equalityFn: shallow,
  },
)

usePlayerStore.subscribe(
  ({ songlist }) => [
    songlist.currentList,
    songlist.radioList,
    songlist.podcastList,
    songlist.currentSongIndex,
  ],
  () => {
    usePlayerStore.getState().actions.updateQueueChecks()
  },
  {
    equalityFn: shallow,
  },
)

usePlayerStore.subscribe(
  (state) => [
    selectCurrentSong(state),
    state.playerState.isPlaying,
    state.playerState.currentDuration,
  ],
  () => {
    discordRpc.sendCurrentSong()
  },
  {
    equalityFn: shallow,
  },
)

function desktopStateListener() {
  if (!isDesktop()) return

  const { togglePlayPause, playPrevSong, playNextSong } =
    usePlayerStore.getState().actions

  if (window.api && window.api.playerStateListener) {
    window.api.playerStateListener((action) => {
      if (action === 'togglePlayPause') togglePlayPause()
      if (action === 'skipBackwards') playPrevSong()
      if (action === 'skipForward') playNextSong()
    })
  }
}

// Вызываем после загрузки страницы
setTimeout(() => {
  desktopStateListener()
}, 100)

function updateDesktopState() {
  if (!isDesktop()) return

  const { isPlaying, hasPrev, hasNext } = usePlayerStore.getState().playerState
  const { currentList, podcastList, radioList } =
    usePlayerStore.getState().songlist

  const hasSongs = currentList.length >= 1
  const hasPodcasts = podcastList.length >= 1
  const hasRadios = radioList.length >= 1

  window.api.updatePlayerState({
    isPlaying,
    hasPrevious: hasPrev,
    hasNext,
    hasSonglist: hasSongs || hasPodcasts || hasRadios,
  })
}

updateDesktopState()

usePlayerStore.subscribe(
  (state) => [
    state.playerState.isPlaying,
    state.playerState.hasPrev,
    state.playerState.hasNext,
    state.songlist.currentList,
  ],
  () => {
    updateDesktopState()
  },
  {
    equalityFn: shallow,
  },
)

// Подписка на изменения URL для бесшовного переключения
// НЕ перезапускаем текущий трек - он доигрывается из буфера
// Следующий трек автоматически возьмёт новый URL из appStore
let previousUrl: string | null = null
useAppStore.subscribe(
  (state) => state.data.url,
  async (newUrl) => {
    if (previousUrl && newUrl !== previousUrl) {
      console.log('[PlayerStore] URL changed from', previousUrl, 'to', newUrl)
      console.log(
        '[PlayerStore] Current track will continue playing, next track will use new URL',
      )

      // Обновляем данные трека (coverUrl, quality и т.д.)
      const playerState = usePlayerStore.getState()
      const currentSong = selectCurrentSong(playerState)

      if (currentSong?.id && !currentSong.isLocal) {
        try {
          // Получаем актуальные данные о треке с нового сервера
          const updatedSong = await subsonic.songs.getSong(currentSong.id)
          if (updatedSong) {
            console.log('[PlayerStore] Updated song metadata from new URL')
            // Примечание: currentList модифицировать нельзя (readonly),
            // но следующий трек всё равно загрузится с нового URL
          }
        } catch (error) {
          console.warn('[PlayerStore] Failed to update song metadata:', error)
        }
      }
    }
    previousUrl = newUrl
  },
)

export const usePlayerActions = () => usePlayerStore((state) => state.actions)

export const usePlayerSonglist = () =>
  usePlayerStore((state) => {
    const { currentList, currentSongIndex, podcastList, radioList } =
      state.songlist

    return {
      currentList,
      // Производное значение, а не поле songlist.currentSong: иначе
      // PlayerProgress (он читает currentSong отсюда) мог получить устаревшую
      // копию и упасть на currentSong.id.
      currentSong: selectCurrentSong(state),
      currentSongIndex,
      podcastList,
      radioList,
    }
  })

/**
 * Текущий трек — ВСЕГДА позиция в списке.
 *
 * Раньше songlist.currentSong хранил отдельную копию трека, которую обновляла
 * подписка на [currentList, currentSongIndex]. Снимок успевал устареть: стоило
 * изменить индекс в обход подписки — и копия оставалась прежней (или пустой),
 * а PlayerProgress падал на currentSong.id. Сегодня это воспроизвелось при
 * установке currentSongIndex напрямую.
 *
 * Источник правды один: currentList[currentSongIndex]. Копии в сторе нет —
 * поле songlist.currentSong удалено из ISongList, все читатели идут через
 * селектор. Если позиция вне списка, отдаётся EMPTY_SONG (общий пустой объект).
 */
export function selectCurrentSong(state: IPlayerContext): ISong {
  // Возвращаем ISong, а не ISong | undefined: прежнее поле тоже было всегда
  // «объектом» — на пустой очереди там лежал {} as ISong, и потребители были
  // рассчитаны ровно на это. Смена контракта на undefined заставила бы
  // трогать полсотни мест и раздула бы правку — а чинится здесь только
  // рассинхрон, а не форма.
  //
  // Пустой трек — ОДИН объект на модуль, а не `{}` в каждом вызове: селектор
  // подписан через shallow, и свежий литерал каждый раз ломал бы равенство —
  // подписка срабатывала бы на любое изменение стора и заново публиковала
  // Discord RPC.
  return (
    state.songlist.currentList[state.songlist.currentSongIndex] ?? EMPTY_SONG
  )
}

export const usePlayerCurrentSong = () => usePlayerStore(selectCurrentSong)

export const usePlayerCurrentSongIndex = () =>
  usePlayerStore((state) => state.songlist.currentSongIndex)

export const usePlayerProgress = () =>
  usePlayerStore((state) => state.playerProgress.progress)

export const usePlayerVolume = () => ({
  volume: usePlayerStore((state) => state.playerState.volume),
  setVolume: usePlayerStore((state) => state.actions.setVolume),
  handleVolumeWheel: usePlayerStore((state) => state.actions.handleVolumeWheel),
})

export const useVolumeSettings = () =>
  usePlayerStore((state) => state.settings.volume)

export const useReplayGainState = () => {
  const { enabled, type, preAmp, error, defaultGain } = usePlayerStore(
    (state) => state.settings.replayGain.values,
  )

  return {
    replayGainEnabled: enabled,
    replayGainType: type,
    replayGainPreAmp: preAmp,
    replayGainError: error,
    replayGainDefaultGain: defaultGain,
  }
}

export const useReplayGainActions = () =>
  usePlayerStore((state) => state.settings.replayGain.actions)

export const useFullscreenPlayerSettings = () =>
  usePlayerStore((state) => state.settings.fullscreen)

export const useLrcLibSettings = () =>
  usePlayerStore((state) => state.settings.privacy.lrclib)

export const useLyricsSettings = () =>
  usePlayerStore((state) => state.settings.lyrics)

export const usePlayerSettings = () => usePlayerStore((state) => state.settings)

export const usePlayerMediaType = () => {
  const mediaType = usePlayerStore((state) => state.playerState.mediaType)
  const isSong = mediaType === 'song'
  const isRadio = mediaType === 'radio'
  const isPodcast = mediaType === 'podcast'

  return {
    isSong,
    isRadio,
    isPodcast,
  }
}

export const usePlayerIsPlaying = () =>
  usePlayerStore((state) => state.playerState.isPlaying)

export const usePlayerDuration = () =>
  usePlayerStore((state) => state.playerState.currentDuration)

export const usePlayerSongStarred = () =>
  usePlayerStore((state) => state.playerState.isSongStarred)

export const usePlayerShuffle = () =>
  usePlayerStore((state) => state.playerState.isShuffleActive)

export const usePlayerLoop = () =>
  usePlayerStore((state) => state.playerState.loopState)

export const usePlayerPrevAndNext = () =>
  usePlayerStore((state) => ({
    hasPrev: state.playerState.hasPrev,
    hasNext: state.playerState.hasNext,
  }))

export const usePlayerRef = () =>
  usePlayerStore((state) => state.playerState.audioPlayerRef)

export const getVolume = () => usePlayerStore.getState().playerState.volume

export const useMainDrawerState = () =>
  usePlayerStore((state) => ({
    mainDrawerState: state.playerState.mainDrawerState,
    setMainDrawerState: state.actions.setMainDrawerState,
    toggleQueueAndLyrics: state.actions.toggleQueueAndLyrics,
    closeDrawer: state.actions.closeDrawer,
  }))

export const useQueueState = () =>
  usePlayerStore((state) => ({
    queueState: state.playerState.queueState,
    setQueueState: state.actions.setQueueState,
    toggleQueueAction: state.actions.toggleQueueAction,
  }))

export const useLyricsState = () =>
  usePlayerStore((state) => ({
    lyricsState: state.playerState.lyricsState,
    setLyricsState: state.actions.setLyricsState,
    toggleLyricsAction: state.actions.toggleLyricsAction,
  }))

export const useSongColor = () =>
  usePlayerStore((state) => {
    const { currentSongColor, currentSongColorIntensity, queue } =
      state.settings.colors
    const { useSongColor, blur } = state.settings.colors.bigPlayer
    const {
      setCurrentSongColor,
      setUseSongColorOnQueue,
      setUseSongColorOnBigPlayer,
      setBigPlayerBlurValue,
      setCurrentSongIntensity,
    } = state.actions

    return {
      currentSongColor,
      setCurrentSongColor,
      currentSongColorIntensity,
      setCurrentSongIntensity,
      useSongColorOnQueue: queue.useSongColor,
      useSongColorOnBigPlayer: useSongColor,
      setUseSongColorOnQueue,
      setUseSongColorOnBigPlayer,
      bigPlayerBlur: blur,
      setBigPlayerBlurValue,
    }
  })

export const usePlayerCurrentList = () =>
  usePlayerStore((state) => state.songlist.currentList)

export const usePlayerFullscreen = () =>
  usePlayerStore((state) => state.fullscreen)
