import { EpisodeWithPodcast } from './responses/podcasts'
import { Radio } from './responses/radios'
import { ISong } from './responses/song'

export enum LoopState {
  Off = 0,
  All = 1,
  One = 2,
}

export interface ISongList {
  shuffledList: ISong[]
  currentList: ISong[]
  currentSongIndex: number
  originalList: ISong[]
  originalSongIndex: number
  radioList: Radio[]
  podcastList: EpisodeWithPodcast[]
  podcastListProgresses: number[]
  sharedTracksInfo?: Record<
    string,
    { accounts: string[]; totalPlays: number; songKey?: string }
  > // Информация о shared listens
  currentPlaylistName?: string // Название текущего плейлиста для Title Bar
}

export interface IPlayerState {
  isPlaying: boolean
  loopState: LoopState
  isShuffleActive: boolean
  isSongStarred: boolean
  volume: number
  currentDuration: number
  mediaType: 'song' | 'radio' | 'podcast'
  currentPlaybackRate: number
  audioPlayerRef: HTMLAudioElement | null
  mainDrawerState: boolean
  queueState: boolean
  lyricsState: boolean
  hasPrev: boolean
  hasNext: boolean
}

export interface IPlayerProgress {
  progress: number
}

export interface IVolumeSettings {
  min: number
  max: number
  step: number
  wheelStep: number
}

export type ReplayGainType = 'track' | 'album'

interface IReplayGainData {
  enabled: boolean
  type: ReplayGainType
  preAmp: number
  error: boolean
  defaultGain: number
}

interface IReplayGainActions {
  setReplayGainEnabled: (value: boolean) => void
  setReplayGainType: (value: ReplayGainType) => void
  setReplayGainPreAmp: (value: number) => void
  setReplayGainError: (value: boolean) => void
  setReplayGainDefaultGain: (value: number) => void
}

interface IReplayGain {
  values: IReplayGainData
  actions: IReplayGainActions
}

interface IFullscreen {
  autoFullscreenEnabled: boolean
  setAutoFullscreenEnabled: (value: boolean) => void
}

interface ILyrics {
  preferSyncedLyrics: boolean
  setPreferSyncedLyrics: (value: boolean) => void
}

interface LrcLib {
  enabled: boolean
  setEnabled: (value: boolean) => void
  customUrlEnabled: boolean
  setCustomUrlEnabled: (value: boolean) => void
  customUrl: string
  setCustomUrl: (value: string) => void
}

export interface IPrivacySettings {
  lrclib: LrcLib
}

interface IBlurSettings {
  value: number
  settings: {
    min: number
    max: number
    step: number
  }
}

interface IBigPlayerSettings {
  useSongColor: boolean
  blur: IBlurSettings
}

interface IQueueSettings {
  useSongColor: boolean
}

interface IColorsSettings {
  currentSongColor: string | null
  currentSongColorIntensity: number
  bigPlayer: IBigPlayerSettings
  queue: IQueueSettings
}

export interface IPlayerSettings {
  volume: IVolumeSettings
  fullscreen: IFullscreen
  lyrics: ILyrics
  replayGain: IReplayGain
  privacy: IPrivacySettings
  colors: IColorsSettings
}

export interface IPlayerFullscreen {
  isFullscreen: boolean
  setIsFullscreen: (value: boolean) => void
  reset: () => void
}

export interface IPlayerActions {
  playSong: (song: ISong) => void
  /**
   * Реальная сигнатура шире, чем была объявлена: 4-й и 5-й аргументы
   * (sharedTracksInfo и playlistName) молча терялись на типе, и из-за этого
   * currentPlaylistName не выставлялся. См. player.store.ts.
   */
  setSongList: (
    songlist: ISong[],
    index: number,
    shuffle?: boolean,
    sharedTracksInfo?: Record<
      string,
      { accounts: string[]; totalPlays: number; songKey?: string }
    >,
    playlistName?: string,
  ) => void
  checkIsSongStarred: () => void
  starSongInQueue: (id: string) => void
  starCurrentSong: () => Promise<void>
  setPlayingState: (status: boolean) => void
  togglePlayPause: () => void
  toggleLoop: () => void
  toggleShuffle: () => void
  checkActiveSong: (id: string) => boolean
  playNextSong: () => void
  playPrevSong: () => void
  hasNextSong: () => boolean
  hasPrevSong: () => boolean
  isPlayingOneSong: () => boolean
  clearPlayerState: () => void
  resetProgress: () => void
  setProgress: (progress: number) => void
  setVolume: (volume: number) => void
  handleVolumeWheel: (isScrollingDown: boolean) => void
  setCurrentDuration: (duration: number) => void
  setPlayRadio: (list: Radio[], index: number) => void
  setAudioPlayerRef: (ref: HTMLAudioElement) => void
  setNextOnQueue: (songlist: ISong[]) => void
  /**
   * Заменить ВСЁ после текущего трека (морф волны при смене пилюли).
   * В отличие от setSongList не трогает currentSongIndex и playerProgress:
   * текущий трек доигрывает с той же секунды, а запас старой вайбовой
   * очереди исчезает.
   */
  setQueueTail: (songlist: ISong[]) => void
  setLastOnQueue: (songlist: ISong[]) => void
  removeSongFromQueue: (id: string) => void
  /**
   * Вырезать из очереди уже stand-by треки забаненных артистов.
   * Текущий трек и всё до него остаются на месте — индексы не сдвигаются.
   * Бан может быть ID, именем или 'name:<имя>' — семантика ban-filter.
   */
  purgeArtistFromQueue: (bannedArtists: string[]) => void
  moveSongInQueue: (fromIndex: number, toIndex: number) => void
  setMainDrawerState: (state: boolean) => void
  setQueueState: (state: boolean) => void
  toggleQueueAction: () => void
  setLyricsState: (state: boolean) => void
  toggleLyricsAction: () => void
  toggleQueueAndLyrics: () => void
  closeDrawer: () => void
  playFirstSongInQueue: () => void
  handleSongEnded: () => Promise<void> | void
  getCurrentProgress: () => number
  resetConfig: () => void
  setPlayPodcast: (
    list: EpisodeWithPodcast[],
    index: number,
    progress: number,
  ) => void
  setUpdatePodcastProgress: (value: number) => void
  getCurrentPodcastProgress: () => number
  setPlaybackRate: (value: number) => void
  setNextPodcast: (episode: EpisodeWithPodcast, progress: number) => void
  setLastPodcast: (episode: EpisodeWithPodcast, progress: number) => void
  updateQueueChecks: () => void
  setCurrentSongColor: (value: string | null) => void
  setCurrentSongIntensity: (value: number) => void
  setUseSongColorOnQueue: (value: boolean) => void
  setUseSongColorOnBigPlayer: (value: boolean) => void
  setBigPlayerBlurValue: (value: number) => void
}

export interface IPlayerContext {
  songlist: ISongList
  playerState: IPlayerState
  fullscreen: IPlayerFullscreen
  playerProgress: IPlayerProgress
  settings: IPlayerSettings
  actions: IPlayerActions
}
