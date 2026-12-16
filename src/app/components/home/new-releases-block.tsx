import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Loader2, Play, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getSimpleCoverArtUrl } from '@/api/httpClient'
import { subsonic } from '@/service/subsonic'
import { fetchBrainNotifications } from '@/service/brain-notifications'
import { usePlayerActions } from '@/store/player.store'
import type { ISong } from '@/types/responses/song'
import type { Albums } from '@/types/responses/album'
import { cn } from '@/lib/utils'

interface ReleaseCard {
  id: string
  artistName: string
  releaseTitle: string
  meta: string
  /** Большой круг — фото артиста */
  artistImage: string | null
  /** Маленькая картинка на плашке — обложка релиза */
  albumCover: string
  track?: ISong
  album?: Albums
}

const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
]

/** Год релиза альбома: releaseDate/originalReleaseDate, иначе year. */
function albumReleaseYear(album: Albums): number | null {
  const raw = album as Albums & {
    releaseDate?: string
    originalReleaseDate?: string
  }
  const iso = raw.releaseDate || raw.originalReleaseDate
  if (iso) {
    const d = new Date(iso)
    if (!Number.isNaN(d.getTime())) return d.getFullYear()
  }
  return typeof album.year === 'number' && album.year > 0 ? album.year : null
}

function isRecentYear(year: number | null | undefined, cutoff: number): boolean {
  return typeof year === 'number' && year >= cutoff
}

/** «сингл · 11 декабря» / «альбом · 2026» как в Яндекс Музыке. */
function formatReleaseMeta(opts: {
  single: boolean
  dateRaw?: string | null
  year?: number | null
}): string {
  const kind = opts.single ? 'сингл' : 'альбом'
  if (opts.dateRaw) {
    const d = new Date(opts.dateRaw)
    if (!Number.isNaN(d.getTime())) {
      return `${kind} · ${d.getDate()} ${MONTHS[d.getMonth()]}`
    }
  }
  if (opts.year) return `${kind} · ${opts.year}`
  return kind
}

function isSingleAlbum(album: Albums): boolean {
  const types = (album as Albums & { releaseTypes?: string[] }).releaseTypes
  if (Array.isArray(types) && types.some((t) => /single/i.test(t))) return true
  return (album.songCount ?? 0) <= 2
}

/** Кэш картинок артистов на сессию: не дёргаем сервер на каждый рефетч. */
const artistImageCache = new Map<string, string | null>()
let allArtistsImagesPromise: Promise<Map<string, string>> | null = null

function artistImageFromList(a: {
  coverArt?: string
  artistImageUrl?: string
}): string | null {
  if (a.artistImageUrl) return a.artistImageUrl
  if (a.coverArt) return getSimpleCoverArtUrl(a.coverArt, 'artist', '600')
  return null
}

/** Все артисты библиотеки: имена коллабов через «/» ищем по частям. */
function getAllArtistsImages(): Promise<Map<string, string>> {
  if (!allArtistsImagesPromise) {
    allArtistsImagesPromise = subsonic.artists
      .getAll()
      .then((list) => {
        const map = new Map<string, string>()
        for (const a of list ?? []) {
          const img = artistImageFromList(a)
          if (img && a.name) map.set(a.name.trim().toLowerCase(), img)
        }
        return map
      })
      .catch(() => new Map<string, string>())
  }
  return allArtistsImagesPromise
}

/** Разбить коллаб-имя «A/B/C», «A feat. B», «A & B» на отдельных артистов. */
function splitArtistNames(name: string): string[] {
  return name
    .split(/\s*(?:\/|,|;|&|\+|\bfeat\.?|\bft\.?|\bx\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean)
}

async function resolveArtistImage(
  artistId?: string,
  artistName?: string,
): Promise<string | null> {
  let result: string | null = null
  if (artistId) {
    if (artistImageCache.has(artistId)) {
      result = artistImageCache.get(artistId) ?? null
    } else {
      try {
        const artist = await subsonic.artists.getOne(artistId).catch(() => null)
        if (artist) result = artistImageFromList(artist)
      } catch {
        /* ignore */
      }
      if (!result) {
        try {
          const info = await subsonic.artists.getInfo(artistId).catch(() => null)
          if (info?.largeImageUrl) result = info.largeImageUrl
        } catch {
          /* ignore */
        }
      }
      artistImageCache.set(artistId, result)
    }
  }
  if (result) return result

  // Коллаб «Artist1/Artist2»: у общей сущности картинки нет — берём
  // фото любого из участников из общего списка артистов библиотеки.
  const names = artistName ? splitArtistNames(artistName) : []
  if (artistName) names.unshift(artistName.trim())
  if (names.length > 0) {
    const map = await getAllArtistsImages()
    for (const n of names) {
      const img = map.get(n.toLowerCase())
      if (img) return img
    }
  }
  return null
}

/**
 * «Новые релизы» как в Яндекс Музыке — на РЕАЛЬНЫХ данных:
 * 1) новые треки из уведомлений KFB (`meta.tracks`, Library Sync);
 * 2) фолбэк без мозга — свежие альбомы Navidrome (`newest`) с фильтром
 *    по реальному году релиза, чтобы не всплывали старые «новинки» 2019.
 * Карточка: большой круг с ФОТО АРТИСТА и его именем поверх, ниже — плашка
 * с маленькой ОБЛОЖКОЙ РЕЛИЗА, названием, «сингл/альбом · дата» и Play.
 */
export function NewReleasesBlock() {
  const navigate = useNavigate()
  const { setSongList } = usePlayerActions()
  const [busyId, setBusyId] = useState<string | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(false)

  const updateArrows = () => {
    const el = rowRef.current
    if (!el) return
    setCanPrev(el.scrollLeft > 4)
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }

  const scrollByPage = (dir: -1 | 1) => {
    const el = rowRef.current
    if (!el) return
    el.scrollBy({
      left: dir * Math.max(260, el.clientWidth * 0.8),
      behavior: 'smooth',
    })
  }

  const { data } = useQuery<ReleaseCard[] | null>({
    queryKey: ['home-new-releases'],
    staleTime: 1000 * 60 * 5,
    queryFn: async (): Promise<ReleaseCard[] | null> => {
      const cutoffYear = new Date().getFullYear() - 1

      // 1. Реальные новые треки из уведомлений мозга
      try {
        const notifications = await fetchBrainNotifications(50)
        const ids: string[] = []
        const seen = new Set<string>()
        for (const n of notifications) {
          for (const t of n.meta?.tracks ?? []) {
            const id = String(t.id || '').trim()
            if (!id || seen.has(id)) continue
            seen.add(id)
            ids.push(id)
            if (ids.length >= 24) break
          }
          if (ids.length >= 24) break
        }
        if (ids.length > 0) {
          const loaded = await Promise.all(
            ids.map((id) => subsonic.songs.getSong(id).catch(() => null)),
          )
          const tracks = loaded
            .filter((s): s is ISong => !!s)
            .filter((s) => isRecentYear(s.year, cutoffYear))
            .slice(0, 8)
          if (tracks.length > 0) {
            const cards = await Promise.all(
              tracks.map(async (track, index) => {
                const artistId = track.artistId || track.artists?.[0]?.id
                const artistImage = await resolveArtistImage(artistId, track.artist)
                return {
                  id: track.id || `track-${index}`,
                  artistName: track.artist,
                  releaseTitle: track.title,
                  meta: formatReleaseMeta({
                    single: true,
                    year: track.year,
                    dateRaw: track.created,
                  }),
                  artistImage,
                  albumCover: getSimpleCoverArtUrl(track.coverArt, 'song', '500'),
                  track,
                } satisfies ReleaseCard
              }),
            )
            return cards
          }
        }
      } catch {
        /* без мозга — уходим в фолбэк ниже */
      }

      // 2. Фолбэк: недавно добавленные альбомы, только реально свежие
      try {
        const res = await subsonic.albums.getAlbumList({
          type: 'newest',
          size: 60,
        })
        const albums = (res?.list ?? [])
          .filter((a) => !!a?.id)
          .filter((a) => isRecentYear(albumReleaseYear(a), cutoffYear))
          .sort((a, b) => {
            const ya = albumReleaseYear(a) ?? 0
            const yb = albumReleaseYear(b) ?? 0
            if (yb !== ya) return yb - ya
            return new Date(b.created).getTime() - new Date(a.created).getTime()
          })
          .slice(0, 8)
        if (albums.length === 0) return null
        return Promise.all(
          albums.map(async (album) => {
            const raw = album as Albums & {
              releaseDate?: string
              artistImageUrl?: string
            }
            const artistImage =
              raw.artistImageUrl ||
              (await resolveArtistImage(album.artistId, album.artist))
            return {
              id: album.id,
              artistName: album.artist,
              releaseTitle: album.name,
              meta: formatReleaseMeta({
                single: isSingleAlbum(album),
                dateRaw: raw.releaseDate,
                year: albumReleaseYear(album),
              }),
              artistImage,
              albumCover: getSimpleCoverArtUrl(album.coverArt, 'album', '500'),
              album,
            } satisfies ReleaseCard
          }),
        )
      } catch {
        return null
      }
    },
  })

  useEffect(() => {
    updateArrows()
  }, [data])

  if (!data || data.length === 0) return null

  const playTrackCard = (card: ReleaseCard) => {
    if (!card.track) return
    const tracks = data.filter((c): c is ReleaseCard & { track: ISong } => !!c.track)
    const index = tracks.findIndex((c) => c.id === card.id)
    setSongList(
      tracks.map((c) => c.track),
      Math.max(0, index),
      false,
      undefined,
      'Новые релизы',
    )
  }

  const playAlbumCard = async (card: ReleaseCard) => {
    if (!card.album || busyId) return
    setBusyId(card.id)
    try {
      const full = await subsonic.albums.getOne(card.album.id)
      const songs = full?.song ?? []
      if (songs.length > 0) {
        setSongList(songs, 0, false, undefined, card.album.name)
      }
    } finally {
      setBusyId(null)
    }
  }

  const goToAlbum = (card: ReleaseCard) => {
    if (card.album) {
      navigate(`/library/albums/${card.album.id}`)
      return
    }
    playTrackCard(card)
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <button
          onClick={() => navigate('/library/albums')}
          className="flex items-center gap-1 text-xl font-bold transition-opacity hover:opacity-75"
        >
          Новые релизы
          <ChevronRight className="h-5 w-5 opacity-60" />
        </button>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => scrollByPage(-1)}
            disabled={!canPrev}
            aria-label="Назад"
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-full border transition-colors',
              canPrev
                ? 'border-foreground/15 text-foreground hover:bg-foreground/[0.06]'
                : 'border-foreground/10 text-muted-foreground/40 cursor-not-allowed',
            )}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => scrollByPage(1)}
            disabled={!canNext}
            aria-label="Далее"
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-full border transition-colors',
              canNext
                ? 'border-foreground/15 text-foreground hover:bg-foreground/[0.06]'
                : 'border-foreground/10 text-muted-foreground/40 cursor-not-allowed',
            )}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={rowRef}
        onScroll={updateArrows}
        className="grid snap-x snap-mandatory grid-flow-col gap-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{
          gridAutoColumns: 'minmax(210px, calc((100% - 3rem) / 4))',
        }}
      >
        {data.map((card) => {
          const busy = busyId === card.id
          const isAlbum = !!card.album
          return (
            <div key={card.id} className="group snap-start">
              <button
                onClick={() => goToAlbum(card)}
                className="relative block aspect-square w-full overflow-hidden rounded-full bg-muted shadow-md transition-transform duration-300 group-hover:scale-[1.015]"
                title={`${card.releaseTitle} — ${card.artistName}`}
              >
                {card.artistImage ? (
                  <img
                    src={card.artistImage}
                    alt={card.artistName}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/40 to-primary/10">
                    <User className="h-1/3 w-1/3 text-white/60" />
                  </span>
                )}
                <span className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
                <span className="pointer-events-none absolute inset-x-0 bottom-[7%] px-5 text-center text-[16px] font-extrabold leading-tight text-white drop-shadow-md line-clamp-2 break-words">
                  {card.artistName.replace(/\s*\/\s*/g, ' / ')}
                </span>
              </button>

              <div className="relative z-10 -mt-5 mx-1.5 flex items-center gap-3 rounded-[18px] border border-border/60 bg-card/95 p-2.5 pr-3 shadow-lg backdrop-blur-md">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-[10px] bg-muted">
                  <img
                    src={card.albumCover}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-bold leading-tight">
                    {card.releaseTitle}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] leading-tight text-muted-foreground">
                    {card.meta}
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    if (isAlbum) void playAlbumCard(card)
                    else playTrackCard(card)
                  }}
                  disabled={!!busyId}
                  aria-label="Слушать"
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-black shadow-sm transition-transform',
                    busyId ? 'opacity-70' : 'hover:scale-105 active:scale-95',
                  )}
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 fill-black" />
                  )}
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
