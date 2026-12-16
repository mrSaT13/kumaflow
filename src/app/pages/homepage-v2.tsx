/**
 * New Homepage v3.0 — Финальная версия с исправлениями
 * - Адаптивный фон под тему
 * - Все кнопки работают
 * - Радио артистов
 * - Настройки Моей волны
 * - ML рекомендации вместо "AI-сет"
 */

import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  ArrowRightLeft,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Disc,
  Heart,
  History,
  Mic2,
  Music2,
  Pause,
  Play,
  Settings,
  Smartphone,
  Star,
  X,
  Zap,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { getSimpleCoverArtUrl } from '@/api/httpClient'
import MyWaveSettings, {
  getWaveSource,
  isWavePlaylistName,
  readWaveContext,
  saveWaveContext,
  waveLabel,
} from '@/app/components/homepage/my-wave-settings'
import { StreakWidget } from '@/app/components/streak/streak-widget'
import {
  type BrainHandoff,
  useBrainHandoff,
} from '@/app/hooks/use-brain-handoff'
import { useRemotePlayback } from '@/app/hooks/use-remote-playback'
import { getRecentBrainEvents } from '@/service/brain-events'
import {
  mapWaveSettings,
  waveContinue,
  waveSeedGet,
} from '@/service/brain-wave'
import { endBrainRadioSession, startBrainRadioSession } from '@/service/brain-wave-session'
import { readLocalWaveSettings } from '@/service/wave-settings-local'
import {
  isStaleWaveContext,
  setWaveSettingsChanging,
} from '@/service/wave-context'
import { generateMyWavePlaylist } from '@/service/ml-wave-service'
import { myWaveDiscoveryTracker } from '@/service/mywave-discoveries'
import { subsonic } from '@/service/subsonic'
import {
  getGenres,
  getRandomSongs,
  getSongsByGenre,
  getStarredArtists,
} from '@/service/subsonic-api'
import {
  readWaveSeed,
  saveWaveSeed,
  seedLabel,
  type WaveSeed,
} from '@/service/wave-identity'
import { clearWaveSeedPlaylist } from '@/service/wave-seed'
import { useAppStore } from '@/store/app.store'
import { isBrainActive } from '@/store/brain.store'
import { useDopamineSettings } from '@/store/dopamine.store'
import { useML, useMLStore } from '@/store/ml.store'
import { useMLPlaylists } from '@/store/ml-playlists.store'
import { useMLPlaylistsStateActions } from '@/store/ml-playlists-state.store'
import {
  selectCurrentSong,
  usePlayerActions,
  usePlayerStore,
  useSongColor,
} from '@/store/player.store'
import { useThemeStore } from '@/store/theme.store'
import { useHomepageSettings, withWaveDefaults } from '@/store/homepage.store'
import { WaveBlob } from '@/app/components/home/wave-blob'
import {
  KumaWaveBackground,
  type WaveTrio,
} from '@/app/components/home/kuma-wave-background'
import { KumaWaveHero } from '@/app/components/home/kuma-wave-hero'
import { BrainCatalogBlock } from '@/app/components/home/brain-catalog'
import { NewReleasesBlock } from '@/app/components/home/new-releases-block'
import { AudiobooksWidget } from '@/app/components/home/audiobooks-widget'
import { PodcastsWidget } from '@/app/components/home/podcasts-widget'
import { GenreCarousel } from '@/app/components/home/genre-carousel'
import { QuickCapsules, CapsuleCover } from '@/app/components/home/quick-capsules'
import {
  clearActiveCatalogCard,
  fetchBrainCatalog,
  playBrainCatalogCard,
  saveActiveCatalogCard,
  type BrainCatalog,
  type BrainCatalogCard,
} from '@/service/brain-catalog'
import { VibeWaveBackground } from '@/app/components/home/vibe-wave-background'
import {
  extractCoverPalette,
  paletteForTrack,
  type WavePalette,
} from '@/features/wave/palette'
import type { ISong } from '@/types/responses/song'
import { generateCSSGradient, getGenreColor } from '@/utils/genreColors'
import { isDarkTheme } from '@/utils/theme'

// ==================== ХУКИ ====================

function useThemeClasses() {
  const theme = useThemeStore((state) => state.theme)
  const isDark = isDarkTheme(theme)

  return {
    isDark,
    // Токены темы вместо хардкода — карточки следуют за активной темой
    bg: 'bg-background',
    bgGradient: 'bg-background',
    cardBg: 'bg-card border-border',
    cardHover: 'hover:bg-accent',
    text: {
      primary: 'text-foreground',
      secondary: 'text-muted-foreground',
      muted: 'text-muted-foreground/70',
    },
    link: 'text-primary hover:text-primary/80',
    borderDashed: 'border-border',
  }
}

// ==================== КОМПОНЕНТЫ ====================

const CARD_GRADIENTS = {
  myWave: 'from-violet-600 via-purple-500 to-fuchsia-500',
  forYou: 'from-orange-500 to-red-500',
  trends: 'from-blue-500 to-cyan-500',
  favorites: 'from-pink-500 to-rose-500',
  history: 'from-indigo-500 to-purple-500',
  ml: 'from-violet-500 to-indigo-600',
  workout: 'from-emerald-500 to-teal-500',
  relax: 'from-cyan-400 to-blue-500',
  work: 'from-amber-500 to-orange-500',
}

const GRADIENT_ANIMATION = `
  @keyframes gradientShift {
    0% { background-position: 0% 50%; }
    50% { background-position: 100% 50%; }
    100% { background-position: 0% 50%; }
  }
  @keyframes pulse-glow {
    0%, 100% { box-shadow: 0 0 10px rgba(139, 92, 246, 0.2); }
    50% { box-shadow: 0 0 20px rgba(139, 92, 246, 0.4); }
  }
`

interface MLPlaylistCardProps {
  title: string
  description: string
  gradient: string
  icon: React.ReactNode
  tags?: string[]
  onClick: () => void
  onPlay?: () => void // Опциональная кнопка Play
}

function MLPlaylistCard({
  title,
  description,
  gradient,
  icon,
  tags,
  onClick,
  onPlay,
}: MLPlaylistCardProps) {
  return (
    <div
      className={`relative rounded-2xl overflow-hidden aspect-square bg-gradient-to-br ${gradient} text-white text-left group`}
    >
      {/* Основная карточка - клик для открытия */}
      <button
        onClick={onClick}
        className="absolute inset-0 p-5 hover:shadow-2xl transition-all duration-300"
      >
        <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full blur-2xl -translate-y-8 translate-x-8 group-hover:scale-150 transition-transform duration-500" />
        <div className="absolute bottom-0 left-0 w-24 h-24 bg-black/10 rounded-full blur-xl translate-y-6 -translate-x-6" />
        <div className="relative z-10 mb-4 opacity-80 group-hover:opacity-100 group-hover:scale-110 transition-all duration-300">
          {icon}
        </div>
        <div className="relative z-10">
          <h3 className="font-bold text-lg mb-1 group-hover:text-xl transition-all duration-300">
            {title}
          </h3>
          <p className="text-sm opacity-90 line-clamp-2">{description}</p>
          {tags && tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-3">
              {tags.slice(0, 2).map((tag, i) => (
                <span
                  key={i}
                  className="text-xs px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-sm"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </button>

      {/* Кнопка Play - отдельная */}
      {onPlay && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onPlay()
          }}
          className="absolute bottom-4 right-4 z-20 p-3 rounded-full bg-white/30 backdrop-blur-sm opacity-0 group-hover:opacity-100 hover:bg-white/50 transition-all duration-300 translate-y-2 group-hover:translate-y-0"
        >
          <Play className="w-5 h-5 fill-white" />
        </button>
      )}
    </div>
  )
}

/**
 * 🆕 ViralArtistsSection — артисты из истории с лайками
 * Показывает артистов которых пользователь недавно лайкал
 */
function ViralArtistsSection({
  onArtistClick,
}: {
  onArtistClick: (artistId: string, artistName: string) => void
}) {
  const { ratings } = useMLStore()
  const [viralArtists, setViralArtists] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const themeClasses = useThemeClasses()

  useEffect(() => {
    let cancelled = false

    const loadViralArtists = async () => {
      // Берём треки с лайками из ratings
      const likedRatings = Object.entries(ratings)
        .filter(
          ([_, rating]) => rating.like === true && rating.songInfo?.artistId,
        )
        .sort(
          (a, b) =>
            new Date(b[1].lastPlayed || 0).getTime() -
            new Date(a[1].lastPlayed || 0).getTime(),
        )
        .slice(0, 15) // Топ-15 лайкнутых треков

      // Загружаем лайкнутых артистов для обложек
      const starredArtists = await getStarredArtists()
      const artistCoverMap = new Map()
      for (const artist of starredArtists) {
        artistCoverMap.set(artist.id, artist.coverArt)
      }

      // Группируем по артистам
      const artistMap = new Map()
      for (const [_, rating] of likedRatings) {
        const artistId = rating.songInfo!.artistId!
        if (!artistMap.has(artistId)) {
          artistMap.set(artistId, {
            id: artistId,
            name: rating.songInfo!.artist || 'Unknown',
            coverArt: artistCoverMap.get(artistId), // Добавляем coverArt
            likedCount: 0,
            lastLiked: rating.lastPlayed,
          })
        }
        const artist = artistMap.get(artistId)
        artist.likedCount++
      }

      const artists = Array.from(artistMap.values())
        .sort((a, b) => b.likedCount - a.likedCount)
        .slice(0, 12) // Топ-12 артистов по лайкам

      if (!cancelled) {
        console.log(
          '[ViralArtists] Found',
          artists.length,
          'artists from liked history',
        )
        setViralArtists(artists)
        setLoading(false)
      }
    }

    loadViralArtists()
    return () => {
      cancelled = true
    }
  }, [ratings])

  if (loading) {
    return (
      <div className="flex gap-4 overflow-x-auto pb-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="flex-shrink-0 w-[140px] flex flex-col items-center"
          >
            <div className="w-[120px] h-[120px] rounded-full bg-muted animate-pulse" />
            <div className="mt-3 w-20 h-3 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    )
  }

  if (viralArtists.length === 0) {
    return (
      <div
        className={`text-center py-8 rounded-2xl border border-dashed ${themeClasses.cardBg} ${themeClasses.borderDashed}`}
      >
        <Mic2 className={`w-10 h-10 mx-auto mb-2 ${themeClasses.text.muted}`} />
        <p className={`text-sm ${themeClasses.text.secondary}`}>
          Лайкайте треки — здесь появятся артисты из вашей истории
        </p>
      </div>
    )
  }

  return (
    <ScrollContainer>
      {viralArtists.map((artist: any) => (
        <ArtistCircle
          key={artist.id}
          artist={artist}
          onClick={() => onArtistClick(artist.id, artist.name)}
        />
      ))}
    </ScrollContainer>
  )
}

/**
 * 🆕 InStyleArtistsSection — все лайкнутые артисты, рандомно при каждом запуске
 */

// Стабильная пустая ссылка для дефолтов useQuery: `= []` в деструктуризации
// создаёт новый массив каждый рендер и перезапускает эффекты по кругу.
const EMPTY_ARR: any[] = []
function InStyleArtistsSection({
  artists,
  isLoading,
  onArtistClick,
}: {
  artists: any[]
  isLoading: boolean
  onArtistClick: (artistId: string, artistName: string) => void
}) {
  const themeClasses = useThemeClasses()

  // Рандомизация БЕЗ setState-in-effect: shuffle в useMemo, ключ — состав
  // id. Иначе любая смена identity массива artists (рефетч, ререндер)
  // перезапускала эффект → setState → максимум глубины обновлений.
  const artistKey = artists.map((a: any) => a.id).join(',')
  const randomizedArtists = useMemo(() => {
    if (artists.length === 0) return []
    return [...artists].sort(() => Math.random() - 0.5).slice(0, 15)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artistKey])

  if (isLoading) {
    return (
      <div className="flex gap-4 overflow-x-auto pb-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="flex-shrink-0 w-[140px] flex flex-col items-center"
          >
            <div className="w-[120px] h-[120px] rounded-full bg-muted animate-pulse" />
            <div className="mt-3 w-20 h-3 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    )
  }

  if (randomizedArtists.length === 0) {
    return (
      <div
        className={`text-center py-8 rounded-2xl border border-dashed ${themeClasses.cardBg} ${themeClasses.borderDashed}`}
      >
        <Mic2 className={`w-10 h-10 mx-auto mb-2 ${themeClasses.text.muted}`} />
        <p className={`text-sm ${themeClasses.text.secondary}`}>
          Лайкайте треки — здесь появятся любимые артисты
        </p>
      </div>
    )
  }

  return (
    <ScrollContainer>
      {randomizedArtists.map((artist: any) => (
        <ArtistCircle
          key={artist.id}
          artist={artist}
          onClick={() => onArtistClick(artist.id, artist.name)}
        />
      ))}
    </ScrollContainer>
  )
}

interface ArtistCircleProps {
  artist: {
    id: string
    name: string
    coverArt?: string
    artistImageUrl?: string
  }
  onClick: () => void
  discoveryInfo?: any
}

function ArtistCircle({ artist, onClick, discoveryInfo }: ArtistCircleProps) {
  // Формируем URL обложки через getSimpleCoverArtUrl
  const coverUrl = artist.coverArt
    ? getSimpleCoverArtUrl(artist.coverArt, 'artist', '300')
    : artist.artistImageUrl

  return (
    <div className="flex-shrink-0 w-[210px] group flex flex-col items-center relative">
      {/* Круглая картинка - клик для радио */}
      <button
        onClick={onClick}
        className="w-[200px] h-[200px] rounded-full overflow-hidden shadow-md group-hover:shadow-xl transition-all hover:scale-105 bg-gradient-to-br from-gray-300 to-gray-400 relative"
      >
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={artist.name}
            className="w-full h-full object-cover"
            onError={(e) => {
              const target = e.target as HTMLImageElement
              console.log(
                '[ArtistCircle] Image error for:',
                artist.name,
                'URL:',
                coverUrl,
              )
              target.style.display = 'none'
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-600">
            <Mic2 size={32} />
          </div>
        )}
        {/* Play overlay */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <Play className="w-8 h-8 text-white fill-white" />
        </div>
      </button>

      {/* Имя артиста - кликабельная ссылка */}
      <div className="mt-3 text-center w-[170px]">
        <Link
          to={`/library/artists/${artist.id}`}
          className="text-sm font-semibold truncate w-full px-1 block transition-colors cursor-pointer"
          style={{ color: 'var(--theme-accent)' }}
          title={artist.name}
          onClick={(e) => e.stopPropagation()} // Не вызывать радио при клике на имя
        >
          {artist.name}
        </Link>
        {discoveryInfo && (
          <div className="text-[10px] text-gray-500 mt-0.5 truncate px-1">
            {myWaveDiscoveryTracker.formatDiscoveryDate(
              discoveryInfo.discoveredAt,
            )}
          </div>
        )}
      </div>
    </div>
  )
}

interface SectionHeaderProps {
  title: string
  action?: string
  onAction?: () => void
}

function SectionHeader({ title, action, onAction }: SectionHeaderProps) {
  return (
    <div className="flex items-center justify-between mb-4 px-1">
      <h2
        className="text-xl font-bold"
        style={{ color: 'var(--theme-foreground)' }}
      >
        {title}
      </h2>
      {action && (
        <button
          onClick={onAction}
          className="text-sm font-medium flex items-center gap-1 transition-colors"
          style={{ color: 'var(--theme-accent)' }}
        >
          {action} <ChevronRight size={16} />
        </button>
      )}
    </div>
  )
}

function ScrollContainer({ children }: { children: React.ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(true)

  const checkScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    setCanScrollLeft(el.scrollLeft > 10)
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 10)
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    checkScroll()
    el.addEventListener('scroll', checkScroll)
    return () => el.removeEventListener('scroll', checkScroll)
  }, [children, checkScroll])

  const scroll = useCallback((direction: 'left' | 'right') => {
    const el = scrollRef.current
    if (!el) return
    const scrollAmount = 300
    el.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth',
    })
  }, [])

  return (
    <div className="relative">
      {/* Left arrow */}
      {canScrollLeft && (
        <button
          onClick={() => scroll('left')}
          className="absolute left-0 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-popover border border-border text-popover-foreground shadow-lg flex items-center justify-center hover:bg-accent transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}

      {/* Scrollable container */}
      <div
        ref={scrollRef}
        className="flex overflow-x-auto pb-4 gap-4"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {children}
      </div>

      {/* Right arrow */}
      {canScrollRight && (
        <button
          onClick={() => scroll('right')}
          className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-popover border border-border text-popover-foreground shadow-lg flex items-center justify-center hover:bg-accent transition-colors"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      )}
    </div>
  )
}

// ==================== HANDOFF «ПРОДОЛЖИТЬ С …» ====================

/** «N мин назад» для подписи устройства. */
function handoffAge(sec: number | null): string {
  if (sec == null) return 'молчит'
  if (sec < 60) return 'только что'
  if (sec < 3600) return `${Math.floor(sec / 60)} мин назад`
  return `${Math.floor(sec / 3600)} ч назад`
}

/**
 * Ховер карточки «Моя волна»: продолжить с другого устройства.
 * Данные — живой слот мозга (/api/me/devices + /api/wave/resume): трек,
 * позиция и хвост очереди, который сейчас играет телефон/веб. Раньше такой
 * кнопки не было вообще, хотя waveResume() уже был готов.
 */
function BrainHandoffPanel({ handoff }: { handoff: BrainHandoff }) {
  const { devices, target, selectedId, select, resume, resuming } = handoff
  if (devices.length === 0) return null

  // Трек, позиция и хвост очереди — одной строкой в тултип и в подпись.
  const slotText = target
    ? target.available
      ? [
          target.artistName ? `${target.artistName} — ` : '',
          target.trackTitle,
          target.positionSec
            ? ` · ${Math.floor(target.positionSec / 60)}:${String(target.positionSec % 60).padStart(2, '0')}`
            : '',
          target.queueLen ? ` · ещё ${target.queueLen}` : '',
          target.stale ? ' · устройство давно не обновлялось' : '',
        ].join('')
      : 'Устройство отдало слот без трека — подожди следующего обновления'
    : ''

  return (
    <div className="flex flex-wrap items-center gap-2 w-full rounded-xl border border-white/20 bg-white/15 backdrop-blur-md px-2.5 py-1.5 text-white">
      <ArrowRightLeft className="w-3.5 h-3.5 opacity-70 shrink-0" />
      {devices.map((d) => (
        <button
          key={d.deviceId}
          onClick={() => select(d.deviceId)}
          title={
            d.nowPlaying
              ? `Сейчас: ${d.nowPlaying}`
              : 'Устройство без now_playing'
          }
          className={`px-2.5 py-1 rounded-full text-xs font-medium backdrop-blur-sm transition-colors ${
            d.deviceId === selectedId
              ? 'bg-white text-gray-900'
              : 'bg-white/20 hover:bg-white/30 text-white'
          }`}
        >
          {d.displayName}
          <span className="opacity-70"> · {handoffAge(d.ageSec)}</span>
        </button>
      ))}

      {/* Что играет на телефоне — одной строкой, обрезается по ширине.
            Отдельной строкой под чипами секция съедала высоту карточки. */}
      {target?.available && (
        <span
          className="text-xs opacity-75 truncate min-w-0 flex-1"
          title={slotText}
        >
          {slotText}
        </span>
      )}

      <button
        onClick={() => {
          resume(selectedId).catch(() => undefined)
        }}
        disabled={resuming || !selectedId}
        className="ml-auto shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold bg-white text-gray-900 hover:bg-gray-50 active:scale-95 shadow-md transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-1.5"
        title="Перенести очередь и позицию с этого устройства"
      >
        {resuming ? (
          <div className="w-3.5 h-3.5 border-2 border-gray-300 border-t-gray-900 rounded-full animate-spin" />
        ) : (
          <Play className="w-3.5 h-3.5 fill-gray-900" />
        )}
        Продолжить
      </button>
    </div>
  )
}

/**
 * Баннер «Продолжить с другого устройства» — живёт в hero, а не плавающим
 * тостом в плеере. Раньше после × он воскресал каждые 30 секунд; теперь
 * dismissedThisSession (store без persist) скрывает его до перезапуска плеера.
 */
function RemoteHandoffBanner({
  playback,
}: {
  playback: ReturnType<typeof useRemotePlayback>
}) {
  const { remote, busy, takeOver, dismiss } = playback
  if (!remote) return null
  return (
    <div className="flex justify-center pt-3">
      <div
        role="status"
        className="flex max-w-full items-center gap-3 rounded-full glass-player border border-border/40 px-4 py-2 shadow-2xl"
      >
        <Smartphone className="size-4 shrink-0 opacity-70" />
        <div className="min-w-0 text-left text-sm leading-tight">
          <div className="truncate font-medium">
            {remote.track.artist_name} — {remote.track.title}
          </div>
          <div className="truncate text-xs opacity-60">
            Слушали на {remote.device ?? 'другом устройстве'}
            {remote.ageSec != null ? ` · ${handoffAge(remote.ageSec)}` : ''}
          </div>
        </div>
        <button
          onClick={() => void takeOver()}
          disabled={busy}
          className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-gray-900 shadow-md transition-all hover:bg-gray-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? 'Переносим…' : 'Продолжить'}
        </button>
        <button
          type="button"
          aria-label="Скрыть до перезапуска плеера"
          title="Больше не показывать до перезапуска плеера"
          onClick={dismiss}
          className="shrink-0 opacity-50 transition-opacity hover:opacity-100"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  )
}

// ==================== ГЛАВНЫЙ КОМПОНЕНТ ====================

export default function NewHomepage() {
  const navigate = useNavigate()
  const [isGenerating, setIsGenerating] = useState<string | null>(null)
  const [, setMyWaveArtists] = useState<any[]>([])
  const [isWaveSettingsOpen, setIsWaveSettingsOpen] = useState(false)
  // Пилюля активного контекста волны как у Яндекса («Работаю ×»)
  const [waveHint, setWaveHint] = useState<string>('')
  // Сид («В стиле: …») перекрывает пилюли настроений — ровно как у Яндекса.
  // «Работаю» и «В стиле: Reamonn» одновременно не читаются.
  const [waveSeedHint, setWaveSeedHint] = useState<WaveSeed | null>(null)
  const refreshWaveHint = useCallback(() => {
    const seed = readWaveSeed()
    setWaveSeedHint(seed)
    if (seed) {
      setWaveHint(seedLabel(seed))
      return
    }
    try {
      const s = readLocalWaveSettings()
      const hint = [s.activity, s.characteristic, s.mood, s.language]
        .filter((v): v is string => !!v)
        .map((v) => waveLabel(v))
        .join(' • ')
      setWaveHint(hint)
    } catch {
      setWaveHint('')
    }
  }, [])
  useEffect(() => {
    refreshWaveHint()
  }, [refreshWaveHint])
  // Каталог волн KFB: готовые карточки (эпохи/настроения/занятия/тренды).
  // Если мозг выключен или недоступен — блока нет, остаются локальные карточки.
  const [brainCatalog, setBrainCatalog] = useState<BrainCatalog | null>(null)
  const hasBrainCatalog =
    !!brainCatalog && (brainCatalog.sections?.length ?? 0) > 0

  useEffect(() => {
    let alive = true
    if (!isBrainActive()) return
    void fetchBrainCatalog()
      .then((cat) => {
        if (alive && cat) setBrainCatalog(cat)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])
  // Капсула «волна по …»: сервер помнит сид дольше локального JSON и живёт
  // на всех устройствах. Один запрос при входе — проставляем плашку, чтобы
  // «волна по Eminem» не терялась после перезапуска/смены плеера.
  useEffect(() => {
    let alive = true
    void waveSeedGet()
      .then((row) => {
        if (!alive || !row) return
        const label = String(row.label ?? row.ref ?? '').trim()
        if (!label) return
        const seed: WaveSeed = {
          kind: row.kind === 'track' ? 'track' : 'artist',
          label,
        }
        saveWaveSeed(seed)
        setWaveSeedHint(seed)
        setWaveHint(seedLabel(seed))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])
  // × у сида сбрасывает СИД, а не настройки: сбросить «Работаю» вместо
  // «В стиле: Reamonn» — не то же самое.
  const clearWaveHint = useCallback(() => {
    if (readWaveSeed()) {
      // Гасим сид и на сервере: там он якорь волны (стиль держится, пока
      // радио живое), локальный сброс его больше не отменяет.
      clearWaveSeedPlaylist()
      setWaveSeedHint(null)
      setWaveHint('')
      return
    }
    try {
      localStorage.setItem('my-wave-settings', JSON.stringify({}))
    } catch {
      /* ignore */
    }
    setWaveHint('')
  }, [])
  const { getProfile, ratings } = useML()
  const { setSongList, setQueueTail, togglePlayPause } = usePlayerActions()
  // Handoff с другого устройства («Продолжить с …») — живой слот мозга.
  const brainHandoff = useBrainHandoff()
  // Баннер «Продолжить с другого устройства» теперь здесь, в hero.
  // Раньше он висел в player.tsx плавающим тостом и воскресал после ×.
  const remotePlayback = useRemotePlayback()
  // 🌊 Hero «Моя волна»: три вида — KumaWave V1 / V2 / V3 — плюс живая анимация
  // (тумблеры во «Внешнем виде»). Старым persisted-настройкам поля может не
  // хватать — дефолт через withWaveDefaults (там же миграция kuma→v1 и т.д.).
  const homepageSettings = useHomepageSettings()
  const waveLayout = homepageSettings.waveHero?.layout ?? 'v1'
  // Пока шторка настроек волны открыта, AutoDJ не должен дозаправлять хвост:
  // иначе он успевает вернуть старый вайб, и после сохранения пилюль в
  // очереди остаются «чужие» треки. Закрытие снимает паузу синхронно с
  // isOpen — их не рассинхронизировать.
  useEffect(() => {
    setWaveSettingsChanging(isWaveSettingsOpen)
    return () => setWaveSettingsChanging(false)
  }, [isWaveSettingsOpen])
  // Центрированный блок контента у V2 и V3 общий: они отличаются только
  // фоном. Отдельный флаг иначе пришлось бы дублировать в двух местах JSX.
  const waveCentered = waveLayout !== 'v1'
  const waveAlive = homepageSettings.waveHero?.alive ?? true
  // Кроссфейд видов V2/V3: старый фон держим 700мс поверх нового
  // и гасим (opacity 1→0), иначе переключение — резкая подмена.
  // С V1 не кроссфейдим: там другая вёрстка карточки.
  const [fxPrevLayout, setFxPrevLayout] = useState<null | 'v2' | 'v3'>(null)
  const prevLayoutRef = useRef(waveLayout)
  const fxTimer = useRef(0)
  useEffect(() => {
    if (prevLayoutRef.current === waveLayout) return
    const prev = prevLayoutRef.current
    prevLayoutRef.current = waveLayout
    const centered = (l: string) => l === 'v2' || l === 'v3'
    if (centered(prev) && centered(waveLayout)) {
      setFxPrevLayout(prev as 'v2' | 'v3')
      window.clearTimeout(fxTimer.current)
      fxTimer.current = window.setTimeout(() => setFxPrevLayout(null), 700)
    } else {
      setFxPrevLayout(null)
    }
    return () => window.clearTimeout(fxTimer.current)
  }, [waveLayout])
  // v3: ховер-погружение — курсор на карточке ускоряет поток (excited).
  const [waveHover, setWaveHover] = useState(false)
  // Мерж со значениями по умолчанию (у старых сохранений новых полей нет).
  const waveHeroSettings = withWaveDefaults(homepageSettings.waveHero)
  // Треки последней сгенерированной Волны — чтобы кнопка знала, играет ли сейчас Волна
  const waveSongIds = useRef<Set<string>>(new Set())
  // После рестарта ref пуст, а очередь персистится — восстанавливаем контекст
  // волны из localStorage, иначе кнопка не переключится на паузу
  useEffect(() => {
    try {
      const wave = readWaveContext()
      if (wave && wave.ids.length > 0) {
        waveSongIds.current = new Set(wave.ids)
      }
    } catch {
      /* ignore */
    }
  }, [])
  const currentSong = usePlayerStore(selectCurrentSong)
  const isPlaying = usePlayerStore((s) => s.playerState.isPlaying)
  const currentPlaylistName = usePlayerStore(
    (s) => s.songlist.currentPlaylistName,
  )
  // Волна активна, если текущий трек из волны, СГЕНЕРИРОВАННОЙ В ЭТОЙ СЕССИИ
  // (waveSongIds — ref), ЛИБО очередь названа волной (пришла с другого устройства).
  // Раньше было только первое: после handoff ref пуст, флаг false, кнопка
  // предлагала «Запустить Мою волну» вместо «Продолжить».
  const isWaveActive =
    (!!currentSong && waveSongIds.current.has(currentSong.id)) ||
    isWavePlaylistName(currentPlaylistName)
  // Берём названия из сохранённых плейлистов (если есть)
  const { getPlaylist } = useMLPlaylistsStateActions()
  const dailyMixPL = getPlaylist('daily-mix')
  const discoverPL = getPlaylist('discover-weekly')
  const myWavePL = getPlaylist('my-wave')
  const moodMixPL = getPlaylist('mood')
  const timeMixPL = getPlaylist('time-of-day')

  // Функция воспроизведения ML плейлиста
  const handlePlayMLPlaylist = async (type: string) => {
    if (isGenerating) return
    setIsGenerating(type)

    try {
      const playlist = getPlaylist(type)

      if (!playlist || !playlist.songs || playlist.songs.length === 0) {
        toast.warning('Сначала сгенерируйте плейлист!', { type: 'warning' })
        setIsGenerating(null)
        return
      }

      setSongList(playlist.songs, 0)
      toast.success(`▶️ ${playlist.name}`, { type: 'success', autoClose: 2000 })
    } catch (error) {
      console.error(`Ошибка воспроизведения ${type}:`, error)
      toast.error('Ошибка воспроизведения')
    } finally {
      setIsGenerating(null)
    }
  }

  const { settings: playlistSettings } = useMLPlaylists()
  const hideAudiobooksSection = useAppStore((s) => s.pages.hideAudiobooksSection)
  const hidePodcastsSection = useAppStore((s) => s.pages.hidePodcastsSection)
  const themeClasses = useThemeClasses()
  const { streakOnHome } = useDopamineSettings()

  const profile = getProfile()
  const topGenres = Object.entries(profile.preferredGenres || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([genre]) => genre)
  const myWaveGradient = generateCSSGradient(
    topGenres,
    profile.preferredGenres || {},
  )

  // 🌊 Цвета капли: акцент играющего трека → жанр трека → топ-жанр → дефолт.
  // currentSongColor считается асинхронно по обложке и в момент переключения
  // трека ещё принадлежит ПРЕДЫДУЩЕМУ — волна отставала бы на трек.
  // Поэтому пока свежий цвет не приехал, берём жанр нового трека сразу.
  const { currentSongColor } = useSongColor()
  const songId = currentSong?.id
  const [coverStale, setCoverStale] = useState(true)
  const songRef = useRef(songId)
  // 240 мс дебаунс метаданных трека (порт мобильной 3.7.89): при быстром
  // перещёлкивании волна не перекрашивается под каждый промежуточный трек.
  const [settledSongId, setSettledSongId] = useState(songId)
  useEffect(() => {
    const t = setTimeout(() => setSettledSongId(songId), 240)
    return () => clearTimeout(t)
  }, [songId])
  useEffect(() => {
    if (songRef.current !== songId) {
      songRef.current = songId
      setCoverStale(true)
    }
  }, [songId])
  useEffect(() => {
    setCoverStale(false)
  }, [currentSongColor])
  const liveCover =
    settledSongId === songId && !coverStale ? currentSongColor : null
  const isWaveDark = themeClasses.isDark
  const themeAccentHex = isWaveDark ? '#38bdf8' : '#6d5efc'

  // Реальная палитра из обложки (как PaletteGenerator в мобильном):
  // доминирующий цвет + контрастные цвета самой обложки. Пока грузится
  // или если обложка однотонная/недоступна — фолбэк на жанр/хеш.
  const coverKey = currentSong?.coverArt ?? null
  const [coverPaletteState, setCoverPaletteState] = useState<{
    key: string
    palette: WavePalette
  } | null>(null)
  useEffect(() => {
    if (!coverKey) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      const src = /^https?:/i.test(coverKey)
        ? coverKey
        : getSimpleCoverArtUrl(coverKey, 'song', '200')
      void extractCoverPalette(src, themeAccentHex).then((palette) => {
        if (!cancelled && palette) {
          setCoverPaletteState({ key: coverKey, palette })
        }
      })
    }, 240)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [coverKey, themeAccentHex])

  const extractedCoverPalette =
    coverPaletteState && coverPaletteState.key === coverKey
      ? coverPaletteState.palette
      : null

  // 4-цветная палитра: реальные цвета обложки → жанр → хеш id.
  const wavePalette: WavePalette = useMemo(
    () =>
      extractedCoverPalette ??
      paletteForTrack({
        cover: liveCover,
        genreColor: currentSong?.genre
          ? getGenreColor(currentSong.genre)
          : topGenres[0]
            ? getGenreColor(topGenres[0])
            : null,
        id: currentSong?.id,
        themeAccent: themeAccentHex,
      }),
    [
      extractedCoverPalette,
      liveCover,
      currentSong?.id,
      currentSong?.genre,
      topGenres[0],
      themeAccentHex,
    ],
  )

  // SVG-капля получает три цвета из этой же палитры: цвет живёт внутри
  // анимации, а не отдельными пятнами поверх неё.
  const waveColors: WaveTrio = [wavePalette[0], wavePalette[1], wavePalette[2]]

  // Приветствие по времени суток + имя пользователя
  const hour = new Date().getHours()
  let timeGreeting = 'Доброй ночи'
  if (hour >= 5 && hour < 12) timeGreeting = 'Доброе утро'
  else if (hour >= 12 && hour < 18) timeGreeting = 'Добрый день'
  else if (hour >= 18 && hour < 23) timeGreeting = 'Добрый вечер'

  // Получаем имя пользователя из app store
  const appState = useAppStore.getState()
  const userName = appState.data?.username || ''
  const displayName = userName
    ? userName.charAt(0).toUpperCase() + userName.slice(1)
    : ''

  // Загружаем лайкнутые треки из Navidrome
  const { data: navidromeStarredSongs = [] } = useQuery({
    queryKey: ['starred-songs-count'],
    queryFn: async () => {
      const { getStarredSongs } = await import('@/service/subsonic-api')
      return await getStarredSongs()
    },
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
  })

  // Общее количество: локальные + Navidrome (без дублей — используем Set по ID)
  const localLikedIds = new Set(profile.likedSongs || [])
  const navidromeLikedIds = new Set(navidromeStarredSongs.map((s) => s.id))
  const allLikedIds = new Set([...localLikedIds, ...navidromeLikedIds])
  const likedCount = allLikedIds.size

  const { data: allGenres = [] } = useQuery({
    queryKey: ['genres-all'],
    queryFn: getGenres,
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
  })

  // Загружаем лайкнутых артистов (основной источник)
  // ВАЖНО: дефолт берём из модульного EMPTY_ARR, а не `= []` — литерал
  // создавал бы новый identity каждый рендер, и эффект ниже перезапускался
  // бы бесконечно (setState → рендер → новый [] → снова setState).
  const { data: starredData } = useQuery({
    queryKey: ['starred-artists'],
    queryFn: getStarredArtists,
    staleTime: 1000 * 60 * 30,
  })
  const starredArtists = starredData ?? EMPTY_ARR

  // Fallback: случайные артисты из треков
  const { data: randomSongsData } = useQuery({
    queryKey: ['random-songs-for-artists'],
    queryFn: () => getRandomSongs(100),
    enabled: starredArtists.length === 0,
    staleTime: 1000 * 60 * 30,
  })
  const randomSongs = randomSongsData ?? EMPTY_ARR

  // Обложки капсул под hero — меняются от действий: лайки/история/новинки.
  const likedCoverIds = useMemo(() => {
    const rated = Object.entries(ratings)
      .filter(([, r]) => r.like === true)
      .sort(
        (a, b) =>
          new Date(b[1].lastPlayed ?? 0).getTime() -
          new Date(a[1].lastPlayed ?? 0).getTime(),
      )
      .map(([id]) => id)
    const liked = (profile.likedSongs ?? []).filter(
      (id) => !rated.includes(id),
    )
    return [...rated, ...liked].slice(0, 2)
  }, [ratings, profile.likedSongs])
  const { data: likedCapsuleSongs } = useQuery({
    queryKey: ['capsule-liked-covers', likedCoverIds.join(',')],
    enabled: likedCoverIds.length > 0,
    staleTime: 1000 * 60,
    queryFn: async () => {
      const loaded = await Promise.all(
        likedCoverIds.map((id) =>
          subsonic.songs.getSong(id).catch(() => null),
        ),
      )
      return loaded.filter((s): s is ISong => !!s)
    },
  })
  const likedCapsuleCovers = (
    likedCapsuleSongs && likedCapsuleSongs.length > 0
      ? likedCapsuleSongs
      : navidromeStarredSongs
  )
    .slice(0, 2)
    .map((s) => getSimpleCoverArtUrl(s.coverArt, 'song', '150'))

  // История: последние прослушанные из ML-рейтингов.
  const historyCoverIds = useMemo(
    () =>
      Object.entries(ratings)
        .filter(([, r]) => r.lastPlayed && (r.playCount ?? 0) > 0)
        .sort(
          (a, b) =>
            new Date(b[1].lastPlayed ?? 0).getTime() -
            new Date(a[1].lastPlayed ?? 0).getTime(),
        )
        .slice(0, 2)
        .map(([id]) => id),
    [ratings],
  )
  const { data: historyCapsuleSongs } = useQuery({
    queryKey: ['capsule-history-covers', historyCoverIds.join(',')],
    enabled: historyCoverIds.length > 0,
    staleTime: 1000 * 60,
    queryFn: async () => {
      const loaded = await Promise.all(
        historyCoverIds.map((id) =>
          subsonic.songs.getSong(id).catch(() => null),
        ),
      )
      return loaded.filter((s): s is ISong => !!s)
    },
  })

  // Подборки по действиям: частые (Для вас), свежие (Тренды), недавние (История).
  const { data: capsuleAlbums } = useQuery({
    queryKey: ['capsule-action-albums'],
    staleTime: 1000 * 60,
    queryFn: async () => {
      const [frequent, newest, recent] = await Promise.all([
        subsonic.albums
          .getAlbumList({ type: 'frequent', size: 2 })
          .catch(() => null),
        subsonic.albums
          .getAlbumList({ type: 'newest', size: 2 })
          .catch(() => null),
        subsonic.albums
          .getAlbumList({ type: 'recent', size: 2 })
          .catch(() => null),
      ])
      return {
        frequent: frequent?.list ?? [],
        newest: newest?.list ?? [],
        recent: recent?.list ?? [],
      }
    },
  })
  const albumCover = (album: { coverArt?: string } | undefined) =>
    album ? getSimpleCoverArtUrl(album.coverArt, 'album', '150') : undefined
  const historyCapsuleCovers = (
    historyCapsuleSongs && historyCapsuleSongs.length > 0
      ? historyCapsuleSongs
      : capsuleAlbums?.recent ?? []
  )
    .slice(0, 2)
    .map((item) =>
      getSimpleCoverArtUrl(
        (item as { coverArt?: string }).coverArt,
        'song',
        '150',
      ),
    )
  const forYouCapsuleCovers = (capsuleAlbums?.frequent ?? [])
    .slice(0, 2)
    .map((a) => albumCover(a))
  const trendCapsuleCovers = (
    capsuleAlbums?.newest?.length
      ? capsuleAlbums.newest
      : randomSongs.map((s) => ({ coverArt: s.coverArt }))
  )
    .slice(0, 2)
    .map((a) => getSimpleCoverArtUrl(a.coverArt, 'album', '150'))

  // Вычисляем уникальных артистов
  const [artistsToUse, setArtistsToUse] = useState<any[]>([])
  const [artistsLoading, setArtistsLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    const extractArtists = async () => {
      // Приоритет 1: лайкнутые артисты
      if (starredArtists && starredArtists.length > 0) {
        if (!cancelled) {
          const artists = starredArtists.map((a) => ({
            id: a.id,
            name: a.name,
            coverArt: a.coverArt,
            artistImageUrl: a.artistImageUrl,
            isStarred: true,
          }))
          console.log('[Homepage] Using', artists.length, 'starred artists')
          // Стейт — только если состав реально изменился, иначе новый
          // identity массива каждый рефетч = бесконечный цикл рендеров.
          setArtistsToUse((prev) =>
            prev.length === artists.length && prev.every((p, i) => p.id === artists[i].id)
              ? prev
              : artists,
          )
          setArtistsLoading(false)
        }
        return
      }

      // Приоритет 2: артисты из случайных треков
      if (randomSongs && randomSongs.length > 0) {
        const artistMap = new Map()
        for (const song of randomSongs) {
          const artistId = song.artistId || song.artist
          if (artistId && !artistMap.has(artistId)) {
            artistMap.set(artistId, {
              id: artistId,
              name: song.artist || 'Unknown',
              coverArt: song.coverArt,
              isStarred: false,
            })
          }
        }
        const artists = Array.from(artistMap.values())
        if (!cancelled) {
          console.log(
            '[Homepage] Using',
            artists.length,
            'artists from random songs',
          )
          setArtistsToUse((prev) =>
            prev.length === artists.length && prev.every((p, i) => p.id === (artists[i] as any).id)
              ? prev
              : (artists as any[]),
          )
          setArtistsLoading(false)
        }
        return
      }

      if (!cancelled) {
        setArtistsLoading(false)
      }
    }

    extractArtists()
    return () => {
      cancelled = true
    }
  }, [starredArtists, randomSongs])

  // Загружаем артистов из Моей волны при монтировании
  useEffect(() => {
    const discoveries = myWaveDiscoveryTracker.getQualifiedArtists()

    // Маппим на формат ArtistCircle
    const artistData = discoveries.map((d) => ({
      id: d.artistId,
      name: d.artistName,
      coverArt: d.artistImageUrl,
      artistImageUrl: d.artistImageUrl,
      discoveryInfo: d,
    }))

    setMyWaveArtists(artistData)
  }, [])

  const trackCount = playlistSettings.maxTracks || 25

  const handleMyWavePlay = async () => {
    if (isGenerating) return
    setIsGenerating('mywave')

    // Подпись контекста для шапки полноэкранного ("Моя волна под занятие / Работаю")
    const waveHint = (() => {
      try {
        const s = readLocalWaveSettings()
        return [s.activity, s.characteristic, s.mood, s.language]
          .filter((v): v is string => !!v)
          .map((v) => waveLabel(v))
          .join(' • ')
      } catch {
        return ''
      }
    })()

    try {
      // Обычный запуск волны — сид сбрасывается. Иначе после «В стиле: …»
      // капсула продолжит врать, что лента посажена на артиста, хотя
      // запущена обычная волна с пилюлями. Сброс идёт и на сервер.
      clearWaveSeedPlaylist()
      setWaveSeedHint(null)
      // Обычная волна — уже не карточка каталога: Auto-DJ не должен тащить её эпоху.
      clearActiveCatalogCard()
      // P2a: новая волна = новая radio-session. Старая сессия завершается
      // автоматически, все события и выдачи этой волны получат один id.
      const tryBrain = getWaveSource() === 'brain' && isBrainActive()
      startBrainRadioSession(tryBrain ? 'brain' : 'local')
      // Источник как в мобайле: Brain (если выбран и подключен) → иначе локальный ML
      if (tryBrain) {
        try {
          const settingsRaw = readLocalWaveSettings()
          const res = await waveContinue({
            queue: [],
            count: trackCount,
            settings: mapWaveSettings(settingsRaw as Record<string, unknown>),
            excludeIds: [],
            recentEvents: getRecentBrainEvents(),
            rebuildReason: 'radio_start',
            changeReason: 'radioStarted',
          })
          // Настройки сменили, пока стартовала волна: этот ответ устарел —
          // пусть решает морф под новые пилюли, а не полная замена очереди.
          // Важно: только если волна УЖЕ играет. На первом запуске отбрасывать
          // нельзя — морф без очереди упрётся в isGenerating и ничего не сыграет.
          if (res && res.tracks.length > 0 && isWaveActive
              && isStaleWaveContext(res.context_version)) {
            return
          }
          if (res && res.tracks.length > 0) {
            const loaded = await Promise.all(
              res.tracks.map((t) =>
                subsonic.songs
                  .getSong(t.external_id || t.track_id)
                  .catch(() => null),
              ),
            )
            const songs = loaded.filter((s): s is ISong => !!s)
            if (songs.length > 0) {
              waveSongIds.current = new Set(songs.map((s) => s.id))
              saveWaveContext(
                songs.map((s) => s.id),
                waveHint,
                'brain',
              )
              // Имя обязательно: без него isWaveActive остаётся false, а в мозг
              // уходит playlist_name=null и другое устройство не понимает,
              // что продолжает волну.
              setSongList(songs, 0, false, undefined, 'Моя волна')
              toast.success(`KFB: волна (${songs.length} треков)`, {
                type: 'success',
              })
              return
            }
          }
        } catch {
          // тихий фолбек на локальную Волну
        }
      }

      const likedSongIds = profile.likedSongs || []
      // A failed or empty Brain attempt is replaced by a separate local session.
      if (tryBrain) startBrainRadioSession('local')
      const playlist = await generateMyWavePlaylist(
        likedSongIds,
        ratings,
        trackCount,
        true,
      )

      if (playlist.songs.length > 0) {
        waveSongIds.current = new Set(playlist.songs.map((s: any) => s.id))
        saveWaveContext(
          playlist.songs.map((s: any) => s.id),
          waveHint,
          'local',
        )
        // Имя нужно и здесь — см. комментарий в ветке Brain выше.
        setSongList(playlist.songs, 0, false, undefined, 'Моя волна')
        toast.success('Моя волна запущена!', { type: 'success' })
      } else {
        endBrainRadioSession()
      }
    } catch (error) {
      console.error('Ошибка генерации "Моя волна":', error)
      toast.error('Ошибка генерации плейлиста')
      endBrainRadioSession()
    } finally {
      setIsGenerating(null)
    }
  }

  /**
   * Запуск волны из карточки каталога KFB («Волна 2010-е», «Спокойное» и т.п.).
   * Параметры (жёсткая эпоха, пилюли, card_id) уже лежат в card.play.body;
   * треки резолвим в songs тем же путём, что и обычную волну.
   */
  const handleCatalogCardPlay = async (card: BrainCatalogCard) => {
    if (isGenerating) return
    setIsGenerating(card.id)
    try {
      clearWaveSeedPlaylist()
      setWaveSeedHint(null)
      clearActiveCatalogCard()
      startBrainRadioSession('brain')
      const res = await playBrainCatalogCard(card)
      if (res && res.tracks.length > 0) {
        const loaded = await Promise.all(
          res.tracks.map((t) =>
            subsonic.songs
              .getSong(t.external_id || t.track_id)
              .catch(() => null),
          ),
        )
        const songs = loaded.filter((s): s is ISong => !!s)
        if (songs.length > 0) {
          const playlistName = String(
            card.play.body.playlist_name || `Волна ${card.title}`,
          )
          waveSongIds.current = new Set(songs.map((s) => s.id))
          saveWaveContext(
            songs.map((s) => s.id),
            card.title,
            'brain',
          )
          setSongList(songs, 0, false, undefined, playlistName)
          // Запоминаем карточку для докруток Auto-DJ: эпоха/пилюли/card_id
          // должны пережить первую пачку.
          saveActiveCatalogCard(card)
          toast.success(`Волна «${card.title}»: ${songs.length} треков`, {
            type: 'success',
          })
          return
        }
      }
      endBrainRadioSession()
      toast.error(`Не удалось запустить «${card.title}»`)
    } catch (error) {
      console.error('Ошибка запуска карточки каталога:', error)
      endBrainRadioSession()
      toast.error(`Ошибка запуска «${card.title}»`)
    } finally {
      setIsGenerating(null)
    }
  }

  /**
   * Морф волны: пилюли сменились, а в очереди ещё лежит запас старого вайба.
   *
   * Раньше `onApplied` звал handleMyWavePlay(), который делает setSongList(…, 0):
   * волна пересобиралась целиком и прыгала на первый трек. Звучало это не как
   * смена настроения, а как чужой плейлист посреди фона.
   *
   * Теперь: играющий трек доигрывает с той же секунды, запас старого вайба
   * отбрасывается, и мозг докладывает маленькую порцию уже под новый контекст
   * (`current_track_id` + короткий count). Новый вайб слышно через 1-2 трека,
   * и он ощущается именно как переход, а не как обрыв.
   */
  const handleMyWaveMorph = async () => {
    const state = usePlayerStore.getState()
    const list = state.songlist.currentList ?? []
    const idx = state.songlist.currentSongIndex ?? -1
    const current = idx >= 0 ? list[idx] : null
    // Нечего морфить: очередь пуста или играет не волна — обычный старт.
    if (!current || list.length <= 1 || !isWaveActive) {
      await handleMyWavePlay()
      return
    }
    setIsGenerating('mywave')

    try {
      const settingsRaw = readLocalWaveSettings()
      // Смена пилюль уводит от карточки каталога — дальше обычная волна.
      clearActiveCatalogCard()

      // Источник «Локальный» не должен внезапно морфиться через KFB.
      if (getWaveSource() !== 'brain' || !isBrainActive()) {
        const local = await generateMyWavePlaylist(
          profile.likedSongs || [],
          ratings,
          10,
          true,
        )
        if (local.songs.length > 0) {
          waveSongIds.current = new Set([
            ...waveSongIds.current,
            ...local.songs.map((s) => s.id),
          ])
          setQueueTail(local.songs)
          toast.success(`Локальная волна — ${local.songs.length} в новом вайбе`, {
            autoClose: 1600,
          })
        }
        return
      }

      const res = await waveContinue({
        // Уже играющее + один мост: морфимся от того, что звучит сейчас.
        queue: [current.id],
        currentTrackId: current.id,
        count: 5,
        settings: mapWaveSettings(settingsRaw as Record<string, unknown>),
        recentEvents: getRecentBrainEvents(),
        rebuildReason: 'morph',
        changeReason: 'morph',
      })
      if (!res || res.tracks.length === 0) {
        // Мозг не дал — не ломаем играющее. Хвост подчистит авто-докладка.
        return
      }
      // Пока считалось, юзер мог снова сменить пилюли — тогда этот морф
      // устарел, а свежий уже в пути (его запустит следующий onApplied).
      if (isStaleWaveContext(res.context_version)) return
      const loaded = await Promise.all(
        res.tracks.map((t) =>
          subsonic.songs.getSong(t.external_id || t.track_id).catch(() => null),
        ),
      )
      const fresh = loaded.filter((s): s is ISong => !!s)
      if (fresh.length === 0) return

      waveSongIds.current = new Set([
        ...waveSongIds.current,
        ...fresh.map((s) => s.id),
      ])
      setQueueTail(fresh)
      toast.success(`Контекст применён — ${fresh.length} в новом вайбе`, {
        autoClose: 1600,
      })
    } catch (error) {
      console.error('Морф волны не удался:', error)
    } finally {
      setIsGenerating(null)
    }
  }

  // Кнопка Волны: если Волна уже играет — пауза/продолжить без пересборки (как в Яндексе),
  // иначе — сгенерировать новую
  const handleWaveButton = () => {
    if (isGenerating) return
    if (isWaveActive) {
      togglePlayPause()
      return
    }
    handleMyWavePlay()
  }

  const handleGenreClick = async (genreName: string) => {
    if (isGenerating) return
    setIsGenerating(genreName)

    try {
      const songs = await getSongsByGenre(genreName, 50)
      if (songs.length === 0) {
        toast.error(`Нет треков в жанре "${genreName}"`)
        return
      }

      setSongList(songs as any, 0)
      toast.success(`${genreName} — ${songs.length} треков`, {
        type: 'success',
        autoClose: 2000,
      })
    } catch (error) {
      console.error('Failed to generate genre playlist:', error)
      toast.error(`Ошибка: ${genreName}`)
    } finally {
      setIsGenerating(null)
    }
  }

  const handleArtistRadio = async (artistId: string, artistName: string) => {
    if (isGenerating) return
    setIsGenerating(artistId)

    try {
      const { generateArtistRadio } = await import('@/service/ml-wave-service')
      const result = await generateArtistRadio(artistId, 30)

      if (result.songs.length > 0) {
        setSongList(
          result.songs as any,
          0,
          false,
          undefined,
          `Радио · ${artistName}`,
        )
        toast.success(
          `▶️ В стиле ${artistName}: ${result.songs.length} треков`,
          { type: 'success', autoClose: 3000 },
        )
      } else {
        toast.info(`Нет треков для артиста ${artistName}`, { autoClose: 2000 })
      }
    } catch (error) {
      console.error('Failed to generate artist radio:', error)
      toast.error(`Ошибка генерации радио: ${artistName}`)
    } finally {
      setIsGenerating(null)
    }
  }

  // ==================== РЕНДЕР ====================

  return (
    <div
      className="w-full min-h-screen pb-24"
      style={{
        backgroundColor: 'var(--theme-background)',
        color: 'var(--theme-foreground)',
        animation: 'fadeIn 0.3s ease-in-out',
      }}
    >
      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
      <style>{GRADIENT_ANIMATION}</style>

      {/* Hero секция */}
      <div
        className="relative w-full pb-8"
        style={{
          backgroundColor:
            waveCentered && waveLayout === 'v3'
              ? 'transparent'
              : 'var(--theme-background-alternate)',
        }}
      >
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <p
                className="text-sm mb-1"
                style={{ color: 'var(--theme-muted-foreground)' }}
              >
                {timeGreeting}
                {displayName ? `, ${displayName}` : ''}
              </p>
              <h1
                className="text-3xl font-bold"
                style={{ color: 'var(--theme-foreground)' }}
              >
                Главная
              </h1>
            </div>
            <button
              onClick={() => navigate('/search')}
              className="p-2.5 rounded-full transition-colors"
              onMouseEnter={(e) =>
                (e.currentTarget.style.backgroundColor =
                  'var(--theme-background-alternate)')
              }
              onMouseLeave={(e) =>
                (e.currentTarget.style.backgroundColor = 'transparent')
              }
            >
              <svg
                className="w-5 h-5"
                style={{ color: 'var(--theme-muted-foreground)' }}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </button>
          </div>

          {/* Карточка "Моя волна" */}
          <div
            className={
              waveCentered && waveLayout === 'v3'
                ? 'relative group overflow-visible'
                : 'relative rounded-3xl overflow-hidden shadow-xl group'
            }
            onMouseEnter={() => setWaveHover(true)}
            onMouseLeave={() => setWaveHover(false)}
            style={
              waveCentered
                ? waveLayout === 'v3'
                  ? { background: 'transparent' }
                  : { background: isWaveDark ? '#141A26' : '#F1F2F6' }
                : {
                    background: myWaveGradient,
                    backgroundSize: '200% 200%',
                    animation: waveAlive ? 'gradientShift 15s ease infinite' : 'none',
                  }
            }
          >
            {waveCentered ? (
              <div className="absolute inset-0 overflow-visible">
                {waveLayout === 'v3' && (
                  <div key="v3" className="absolute inset-0 overflow-visible opacity-100">
                    <VibeWaveBackground
                      alive={waveAlive}
                      playing={isPlaying}
                      dark={isWaveDark}
                      accent={waveColors?.[0] ?? null}
                      palette={wavePalette}
                      bleed={0.18}
                      genre={currentSong?.genre ?? null}
                      excited={waveHover}
                    />
                  </div>
                )}
                {waveLayout !== 'v3' && (
                  <div key="v2" className="absolute inset-0 transition-opacity duration-700 opacity-100">
                    <KumaWaveBackground
                      alive={waveAlive}
                      playing={isPlaying}
                      dark={isWaveDark}
                      colors={waveColors}
                      genre={currentSong?.genre}
                      effects={waveHeroSettings.effects}
                      lines={waveHeroSettings.lines}
                    />
                  </div>
                )}
                {/* Уходящий слой: поверх нового, гаснет 700мс. Двойная
                    отрисовка только на время перехода. */}
                {fxPrevLayout && fxPrevLayout !== waveLayout && fxPrevLayout !== 'v3' && (
                  <div className="absolute inset-0 transition-opacity duration-700 opacity-0 pointer-events-none">
                    <KumaWaveBackground
                      alive={waveAlive}
                      playing={isPlaying}
                      dark={isWaveDark}
                      colors={waveColors}
                      genre={currentSong?.genre}
                      effects={waveHeroSettings.effects}
                      lines={waveHeroSettings.lines}
                    />
                  </div>
                )}
              </div>
            ) : (
              <>
                <WaveBlob alive={waveAlive} />
                {/* Матовое стекло на ховер: светлое в светлой теме, тёмное в тёмной */}
                <div
                  className={
                    isWaveDark
                      ? 'absolute inset-0 pointer-events-none bg-black/40 backdrop-blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'absolute inset-0 pointer-events-none bg-white/25 backdrop-blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]'
                  }
                />
                <div className="absolute inset-0 pointer-events-none overflow-hidden">
                  <div className="absolute -top-1/2 -bottom-1/2 -left-1/4 w-1/4 rotate-12 bg-gradient-to-r from-transparent via-white/30 to-transparent -translate-x-[200%] group-hover:translate-x-[600%] transition-transform duration-1000 ease-out" />
                </div>
              </>
            )}

            {waveCentered ? (
              <KumaWaveHero
                onPlay={handleWaveButton}
                onOpenSettings={() => setIsWaveSettingsOpen(true)}
                onOpenStats={() => navigate('/ml/stats')}
                isGenerating={isGenerating === 'mywave'}
                isWaveActive={isWaveActive}
                isPlaying={isPlaying}
                waveHint={waveSeedHint ? seedLabel(waveSeedHint) : waveHint}
                onClearHint={clearWaveHint}
                dark={isWaveDark}
                handoffSlot={
                  <>
                    <RemoteHandoffBanner playback={remotePlayback} />
                    {brainHandoff.devices.length > 0 ? (
                      <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 group-hover:grid-rows-[1fr] focus-within:grid-rows-[1fr]">
                        <div className="overflow-hidden">
                          <div className="flex justify-center pt-4 opacity-0 transition-opacity duration-300 group-hover:opacity-100 focus-within:opacity-100">
                            <BrainHandoffPanel handoff={brainHandoff} />
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </>
                }
              />
            ) : (
            <div className="relative z-10 p-8 sm:p-10 flex flex-col sm:flex-row items-center sm:items-start gap-8">
              {/* Левая колонка: иконка волны + стрик под ней.
                  Раньше стрик стоял в ряду кнопок и при нехватке ширины
                  переносился на вторую строку — карточка вырастала. Здесь
                  для него есть постоянное место, и ряд кнопок не страдает. */}
              <div className="flex flex-col items-center gap-3 shrink-0">
                <div
                  className="w-28 h-28 sm:w-36 sm:h-36 rounded-3xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-2xl"
                  style={{ animation: 'pulse-glow 3s ease-in-out infinite' }}
                >
                  <Activity className="w-14 h-14 sm:w-16 sm:h-16 text-white" />
                </div>

                {streakOnHome && (
                  <StreakWidget
                    variant="hero"
                    className="!bg-white/20 !shadow-none border border-white/25 backdrop-blur-sm"
                  />
                )}
              </div>

              <div className="flex-1 text-center sm:text-left">
                <h2 className="text-3xl sm:text-4xl font-bold text-white mb-3 tracking-tight">
                  Моя волна
                </h2>
                <p className="text-white/90 mb-6 max-w-lg text-base sm:text-lg">
                  Персональная музыкальная лента, адаптированная под ваши
                  предпочтения
                </p>

                <div className="flex flex-wrap justify-center sm:justify-start items-center gap-3">
                  <button
                    onClick={handleWaveButton}
                    disabled={!!isGenerating}
                    className="px-5 py-3.5 rounded-2xl font-semibold bg-white text-gray-900 hover:bg-gray-50 active:scale-95 shadow-lg hover:shadow-xl transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center relative group"
                    title={
                      isWaveActive
                        ? isPlaying
                          ? 'Пауза'
                          : 'Продолжить'
                        : 'Запустить Мою волну'
                    }
                  >
                    {isGenerating === 'mywave' ? (
                      <div className="w-5 h-5 border-2 border-gray-400 border-t-gray-900 rounded-full animate-spin" />
                    ) : isWaveActive && isPlaying ? (
                      <Pause className="w-5 h-5 fill-gray-900" />
                    ) : (
                      <Play className="w-5 h-5 fill-gray-900" />
                    )}
                  </button>

                  <button
                    onClick={() => setIsWaveSettingsOpen(true)}
                    className="p-3.5 rounded-2xl font-medium bg-white/20 hover:bg-white/30 text-white backdrop-blur-sm transition-colors flex items-center justify-center group relative"
                    title="Настройки Моей волны"
                  >
                    <Settings className="w-5 h-5" />
                  </button>

                  <button
                    onClick={() => navigate('/ml/stats')}
                    className="p-3.5 rounded-2xl font-medium bg-white/20 hover:bg-white/30 text-white backdrop-blur-sm transition-colors flex items-center justify-center group relative"
                    title="Статистика прослушиваний"
                  >
                    <BarChart3 className="w-5 h-5" />
                  </button>

                  {/* Пилюля активного контекста как у Яндекса */}
                  {waveHint && (
                    <button
                      onClick={clearWaveHint}
                      title={
                        waveSeedHint
                          ? 'Сбросить сид волны'
                          : 'Сбросить настройку волны'
                      }
                      className="px-4 py-2.5 rounded-full bg-white/25 hover:bg-white/35 text-white text-sm font-medium backdrop-blur-sm transition-colors flex items-center gap-2"
                    >
                      {waveHint}
                      <span className="opacity-70">×</span>
                    </button>
                  )}

                  {/* Стрик убран отсюда в левую колонку, под иконку волны. */}
                </div>

                {/* Баннер «Продолжить с другого устройства» — в hero,
                    скрывается по × до следующего запуска плеера. */}
                <RemoteHandoffBanner playback={remotePlayback} />

                {/* Ховер-секция: продолжить очередь с телефона/другого ПК.
                    Показывается только когда мозг видит живой чужой слот.
                    grid-rows 0fr→1fr вместо opacity: в свёрнутом виде панель
                    не занимает место — карточка не растёт «запасной» дырой. */}
                {brainHandoff.devices.length > 0 && (
                  <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 group-hover:grid-rows-[1fr] focus-within:grid-rows-[1fr]">
                    <div className="overflow-hidden">
                      <div className="pt-4 opacity-0 transition-opacity duration-300 group-hover:opacity-100 focus-within:opacity-100">
                        <BrainHandoffPanel handoff={brainHandoff} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
            )}
          </div>
        </div>
      </div>

      {/* Капсулы быстрого доступа под hero — как в Яндекс Музыке */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
        <QuickCapsules
          items={[
            {
              id: 'for-you',
              title: 'Для вас',
              subtitle: 'Персональные рекомендации',
              active: true,
              onClick: () => navigate('/ml/for-you'),
              covers: (
                <>
                  <CapsuleCover src={forYouCapsuleCovers[0]} />
                  <CapsuleCover src={forYouCapsuleCovers[1]} />
                </>
              ),
            },
            {
              id: 'trends',
              title: 'Тренды',
              subtitle: 'Популярное сейчас',
              onClick: () => navigate('/ml/discover'),
              covers: (
                <>
                  <CapsuleCover src={trendCapsuleCovers[0]} />
                  <CapsuleCover src={trendCapsuleCovers[1]} />
                </>
              ),
            },
            {
              id: 'favorites',
              title: 'Мне нравится',
              subtitle: `${likedCount} треков`,
              onClick: () => navigate('/library/favorites'),
              covers: (
                <>
                  <CapsuleCover
                    src={likedCapsuleCovers[0]}
                    icon={<Heart className="h-5 w-5 text-white" />}
                  />
                </>
              ),
            },
            {
              id: 'history',
              title: 'История',
              subtitle: 'Недавно прослушанные',
              onClick: () => navigate('/history'),
              covers: (
                <>
                  <CapsuleCover
                    src={historyCapsuleCovers[0]}
                    icon={<History className="h-5 w-5 text-white" />}
                  />
                </>
              ),
            },
          ]}
        />
      </div>

      {/* Основной контент */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-10">
        {/* Каталог готовых волн KFB (сервер). */}
        {hasBrainCatalog && brainCatalog && (
          <BrainCatalogBlock
            catalog={brainCatalog}
            busyId={isGenerating}
            onPlay={handleCatalogCardPlay}
          />
        )}

        {/* Новые релизы на реальных данных (уведомления KFB / новые альбомы) */}
        <NewReleasesBlock />

        {/* Продолжить слушать · Книги (Audiobookshelf / через мозг) */}
        {!hideAudiobooksSection && <AudiobooksWidget />}

        {/* Подкасты (локальные RSS + мобильный каталог) */}
        {!hidePodcastsSection && <PodcastsWidget />}

        {/* ML Рекомендации: с включённым KFB эти плейлисты живут в «Для вас»
            (/ml/for-you), а на главной их заменяет каталог «Волн». Без мозга
            блок остаётся локальным фолбэком — как раньше. */}
        {!hasBrainCatalog && (
        <div>
          <SectionHeader
            title="ML Рекомендации"
            action="Все"
            onAction={() => navigate('/ml/for-you')}
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <MLPlaylistCard
              title={dailyMixPL?.name || 'Дейли Микс'}
              description={
                dailyMixPL?.description ||
                'Обновляется каждый день на основе ваших вкусов'
              }
              gradient={CARD_GRADIENTS.ml}
              icon={<Zap className="w-10 h-10" />}
              tags={topGenres.slice(0, 2)}
              onClick={() => navigate('/ml/playlist/daily-mix')}
              onPlay={() => handlePlayMLPlaylist('daily-mix')}
            />
            <MLPlaylistCard
              title={discoverPL?.name || 'Открытия недели'}
              description={
                discoverPL?.description || 'Новая музыка каждую неделю'
              }
              gradient={CARD_GRADIENTS.workout}
              icon={<Star className="w-10 h-10" />}
              tags={['новинки', 'открытия']}
              onClick={() => navigate('/ml/playlist/discover-weekly')}
              onPlay={() => handlePlayMLPlaylist('discover-weekly')}
            />
            <MLPlaylistCard
              title={myWavePL?.name || 'Моя Волна'}
              description={
                myWavePL?.description || 'Персональная музыкальная лента'
              }
              gradient={CARD_GRADIENTS.myWave}
              icon={<Activity className="w-10 h-10" />}
              tags={['персональное', 'волна']}
              onClick={() => navigate('/ml/playlist/my-wave')}
              onPlay={() => handlePlayMLPlaylist('my-wave')}
            />
            <MLPlaylistCard
              title={moodMixPL?.name || 'Муд Микс'}
              description={
                moodMixPL?.description || 'Подборка под ваше настроение'
              }
              gradient={CARD_GRADIENTS.relax}
              icon={<Disc className="w-10 h-10" />}
              tags={['настроение', 'vibe']}
              onClick={() => navigate('/ml/playlist/mood')}
              onPlay={() => handlePlayMLPlaylist('mood')}
            />
            <MLPlaylistCard
              title={timeMixPL?.name || 'Время Микс'}
              description={timeMixPL?.description || 'Музыка для времени суток'}
              gradient={CARD_GRADIENTS.work}
              icon={<Calendar className="w-10 h-10" />}
              tags={['время', 'контекст']}
              onClick={() => navigate('/ml/playlist/time-of-day')}
              onPlay={() => handlePlayMLPlaylist('time-of-day')}
            />
          </div>
        </div>
        )}

        {/* Встречали в Моей волне (артисты из истории с лайками) */}
        <div>
          <SectionHeader
            title="Встречали в Моей волне"
            action="Все"
            onAction={() => navigate('/ml/my-wave-encounters')}
          />
          <ViralArtistsSection onArtistClick={handleArtistRadio} />
        </div>

        {/* В стиле (все лайкнутые артисты, рандомно при каждом запуске) */}
        <div>
          <SectionHeader
            title="В стиле"
            action="Все"
            onAction={() => navigate('/ml/in-style-artists')}
          />
          <InStyleArtistsSection
            artists={artistsToUse}
            isLoading={artistsLoading}
            onArtistClick={handleArtistRadio}
          />
        </div>

        {/* Жанры — как «Больше открытий»: заголовок со стрелками и одна
            горизонтальная строка широких цветных карточек */}
        <div>
          {allGenres.length > 0 ? (
            <GenreCarousel
              genres={allGenres
                .filter((g: any) => g.songCount && g.songCount > 0)
                .sort(
                  (a: any, b: any) => (b.songCount || 0) - (a.songCount || 0),
                )
                .slice(0, 16)
                .map((g: any) => ({
                  value: g.value,
                  songCount: g.songCount || 0,
                }))}
              busyGenre={isGenerating}
              onPlay={handleGenreClick}
              onAll={() => navigate('/genres')}
            />
          ) : (
            <div
              className={`text-center py-12 rounded-2xl border border-dashed ${themeClasses.cardBg} ${themeClasses.borderDashed}`}
            >
              <Music2
                className={`w-12 h-12 mx-auto mb-3 ${themeClasses.text.muted}`}
              />
              <p className={`font-medium ${themeClasses.text.secondary}`}>
                Загрузка жанров...
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Шит настроек Волны как в мобайле — открывается шестерёнкой, битого /settings/ml больше нет */}
      <MyWaveSettings
        isOpen={isWaveSettingsOpen}
        onClose={() => {
          setIsWaveSettingsOpen(false)
          // Шторка закрыта — AutoDJ снова может добирать очередь.
          setWaveSettingsChanging(false)
          refreshWaveHint()
        }}
        onApplied={() => {
          refreshWaveHint()
          // Волна уже играет — морфим хвост под новые пилюли, а не пересобираем
          // плейлист с прыжком на первый трек (см. handleMyWaveMorph).
          handleMyWaveMorph()
        }}
      />
    </div>
  )
}
