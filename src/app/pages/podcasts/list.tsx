import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bookmark,
  Check,
  Download,
  Loader2,
  Play,
  Plus,
  Podcast,
  Search,
  Trash2,
} from 'lucide-react'
import { toast } from 'react-toastify'
import { Button } from '@/app/components/ui/button'
import { Input } from '@/app/components/ui/input'
import { useLocalPodcastsStore } from '@/store/local-podcasts.store'
import { usePlayerActions } from '@/store/player.store'
import {
  defaultCatalog,
  searchPodcastCatalog,
  type PodcastCatalogItem,
} from '@/service/podcast-catalog'
import { createPodcastFromRSS } from '@/service/podcast-rss-parser'
import {
  deletePodcastDownload,
  getPodcastDownloadBlobUrl,
  listPodcastDownloads,
  type PodcastDownload,
} from '@/service/podcast-downloads'
import { cn } from '@/lib/utils'

type PodcastTab = 'catalog' | 'favorites' | 'downloaded'

function formatDuration(seconds: number): string {
  const s = Math.round(seconds || 0)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h} ч ${m} мин`
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function parseDurationString(raw: string | number | undefined): number {
  if (typeof raw === 'number') return raw
  if (!raw) return 0
  const s = String(raw).trim()
  if (s.includes(':')) {
    const p = s.split(':').map((x) => parseInt(x, 10) || 0)
    if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2]
    if (p.length === 2) return p[0] * 60 + p[1]
  }
  return parseInt(s, 10) || 0
}

export default function PodcastsPage() {
  const navigate = useNavigate()
  const { setSongList } = usePlayerActions()
  const podcasts = useLocalPodcastsStore((state) => state.podcasts)
  const addPodcast = useLocalPodcastsStore((state) => state.addPodcast)
  const removePodcast = useLocalPodcastsStore((state) => state.removePodcast)

  const [tab, setTab] = useState<PodcastTab>('catalog')
  const [query, setQuery] = useState('')
  const [catalog, setCatalog] = useState<PodcastCatalogItem[]>(() =>
    defaultCatalog(),
  )
  const [searching, setSearching] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rssInput, setRssInput] = useState('')
  const [downloads, setDownloads] = useState<PodcastDownload[]>(() =>
    listPodcastDownloads(),
  )

  useEffect(() => {
    const sync = () => setDownloads(listPodcastDownloads())
    window.addEventListener('podcast-downloads-changed', sync)
    return () => window.removeEventListener('podcast-downloads-changed', sync)
  }, [])

  useEffect(() => {
    let alive = true
    const q = query.trim()
    if (!q) {
      setCatalog(defaultCatalog())
      setSearching(false)
      return
    }
    setSearching(true)
    const timer = setTimeout(() => {
      void searchPodcastCatalog(q)
        .then((list) => {
          if (alive) setCatalog(list)
        })
        .finally(() => {
          if (alive) setSearching(false)
        })
    }, 300)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query])

  const subscribedFeeds = useMemo(
    () => new Set(podcasts.map((p) => p.rssUrl)),
    [podcasts],
  )

  const subscribeCatalog = async (item: PodcastCatalogItem) => {
    const existing = podcasts.find((p) => p.rssUrl === item.feedUrl)
    if (existing) return existing
    const local = await createPodcastFromRSS(item.feedUrl)
    if (!podcasts.some((p) => p.id === local.id || p.rssUrl === local.rssUrl)) {
      addPodcast(local)
    }
    return local
  }

  const openCatalogItem = async (item: PodcastCatalogItem) => {
    if (busyId) return
    setBusyId(item.id)
    const toastId = toast.loading(`Загружаем «${item.title}»...`)
    try {
      const local = await subscribeCatalog(item)
      toast.update(toastId, {
        render: `Подкаст «${local.title}» готов`,
        type: 'success',
        isLoading: false,
        autoClose: 1500,
      })
      navigate(`/library/podcasts/${local.id}`)
    } catch (error) {
      console.error('[PodcastsPage] subscribe failed:', error)
      toast.update(toastId, {
        render: 'Не удалось загрузить RSS подкаста',
        type: 'error',
        isLoading: false,
        autoClose: 3000,
      })
    } finally {
      setBusyId(null)
    }
  }

  const playCatalogItem = async (item: PodcastCatalogItem) => {
    if (busyId) return
    setBusyId(item.id)
    try {
      const local = await subscribeCatalog(item)
      let episodes: any[] = []
      try {
        const raw = localStorage.getItem(`podcast-episodes-${local.id}`)
        episodes = raw ? JSON.parse(raw) : []
      } catch {
        episodes = []
      }
      if (!Array.isArray(episodes) || episodes.length === 0) {
        toast.error('В подкасте нет эпизодов')
        return
      }
      const songs = episodes.map((ep: any) => ({
        id: ep.id,
        title: ep.title,
        artist: local.author,
        album: local.title,
        coverArt: local.imageUrl,
        url: ep.audioUrl,
        isPodcast: true,
        isLocal: true,
        duration: parseDurationString(ep.duration),
      }))
      setSongList(songs as any, 0, false, undefined, local.title)
      toast.success(`Запуск: ${episodes[0]?.title || local.title}`)
    } catch (error) {
      console.error('[PodcastsPage] play failed:', error)
      toast.error('Не удалось запустить подкаст')
    } finally {
      setBusyId(null)
    }
  }

  const subscribeRss = async () => {
    const url = rssInput.trim()
    if (!url) return
    const toastId = toast.loading('Загружаем RSS...')
    try {
      const local = await createPodcastFromRSS(url)
      if (!podcasts.some((p) => p.id === local.id || p.rssUrl === local.rssUrl)) {
        addPodcast(local)
      }
      setRssInput('')
      toast.update(toastId, {
        render: `Подкаст «${local.title}» добавлен`,
        type: 'success',
        isLoading: false,
        autoClose: 2000,
      })
      setTab('favorites')
    } catch (error) {
      console.error('[PodcastsPage] rss add failed:', error)
      toast.update(toastId, {
        render: 'Не удалось разобрать RSS по этой ссылке',
        type: 'error',
        isLoading: false,
        autoClose: 3000,
      })
    }
  }

  const playDownloaded = async (download: PodcastDownload) => {
    const blobUrl = await getPodcastDownloadBlobUrl(download)
    if (!blobUrl) {
      toast.error('Файл не найден в кэше')
      return
    }
    setSongList(
      [
        {
          id: download.id,
          title: download.title,
          artist: download.podcastTitle,
          album: download.podcastTitle,
          coverArt: download.imageUrl,
          url: blobUrl,
          isPodcast: true,
          isLocal: true,
          duration: download.duration,
        } as any,
      ],
      0,
      false,
      undefined,
      download.podcastTitle,
    )
    toast.success(`Запуск: ${download.title}`)
  }

  const tabs: Array<{ id: PodcastTab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'catalog', label: 'Каталог', icon: <Search className="h-4 w-4" /> },
    {
      id: 'favorites',
      label: 'Избранное',
      icon: <Bookmark className="h-4 w-4" />,
      count: podcasts.length,
    },
    {
      id: 'downloaded',
      label: 'Скачанное',
      icon: <Download className="h-4 w-4" />,
      count: downloads.length,
    },
  ]

  return (
    <div className="w-full min-h-screen px-6 py-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex items-center gap-2">
          <Podcast className="h-6 w-6" />
          <h1 className="text-3xl font-bold">Подкасты</h1>
        </div>

        {/* Подвкладки */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 pb-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-colors',
                tab === t.id
                  ? 'bg-foreground/[0.08] font-semibold text-foreground dark:bg-white/[0.12]'
                  : 'font-medium text-muted-foreground hover:text-foreground',
              )}
            >
              {t.icon}
              {t.label}
              {typeof t.count === 'number' && t.count > 0 && (
                <span className="rounded-full bg-primary/15 px-1.5 text-[11px] text-primary">
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* КАТАЛОГ */}
        {tab === 'catalog' && (
          <div className="space-y-5">
            <div className="relative max-w-xl">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск подкастов (iTunes, Podster, pc.st)"
                className="pl-9"
              />
              {searching && (
                <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
              )}
            </div>

            {!searching && catalog.length === 0 ? (
              <div className="py-16 text-center text-muted-foreground">
                <Podcast className="mx-auto mb-3 h-12 w-12 opacity-50" />
                <p>Ничего не найдено</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {catalog.map((item) => {
                  const busy = busyId === item.id
                  const subscribed = !!item.feedUrl && subscribedFeeds.has(item.feedUrl)
                  return (
                    <div
                      key={item.id}
                      className="group cursor-pointer"
                      onClick={() => void openCatalogItem(item)}
                    >
                      <div className="relative aspect-square overflow-hidden rounded-[14px] bg-muted shadow-sm">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                            <Podcast className="h-10 w-10" />
                          </div>
                        )}
                        {busy && (
                          <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
                            <Loader2 className="h-7 w-7 animate-spin" />
                          </span>
                        )}
                        {subscribed && (
                          <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            void playCatalogItem(item)
                          }}
                          disabled={!!busyId}
                          title="Слушать"
                          className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-white text-black opacity-0 shadow transition-opacity group-hover:opacity-100"
                        >
                          <Play className="h-4 w-4 fill-black" />
                        </button>
                      </div>
                      <div className="mt-2 truncate text-[13px] font-semibold leading-tight">
                        {item.title}
                      </div>
                      <div className="truncate text-[12px] text-muted-foreground">
                        {item.author}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ИЗБРАННОЕ */}
        {tab === 'favorites' && (
          <div className="space-y-5">
            <div className="flex max-w-xl items-center gap-2">
              <Input
                value={rssInput}
                onChange={(e) => setRssInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void subscribeRss()
                }}
                placeholder="RSS-ссылка или страница подкаста"
              />
              <Button onClick={() => void subscribeRss()} disabled={!rssInput.trim()} className="gap-1.5">
                <Plus className="h-4 w-4" />
                Добавить
              </Button>
            </div>

            {podcasts.length === 0 ? (
              <div className="py-16 text-center text-muted-foreground">
                <Bookmark className="mx-auto mb-3 h-12 w-12 opacity-50" />
                <p>Подписок пока нет — добавьте подкаст из каталога</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {podcasts.map((podcast) => (
                  <div
                    key={podcast.id}
                    className="group cursor-pointer"
                    onClick={() => navigate(`/library/podcasts/${podcast.id}`)}
                  >
                    <div className="relative aspect-square overflow-hidden rounded-[14px] bg-muted shadow-sm">
                      {podcast.imageUrl ? (
                        <img
                          src={podcast.imageUrl}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                          <Podcast className="h-10 w-10" />
                        </div>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          removePodcast(podcast.id)
                          toast.info('Подкаст удалён из избранного')
                        }}
                        title="Удалить из избранного"
                        className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity hover:bg-black/70 group-hover:opacity-100"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2 truncate text-[13px] font-semibold leading-tight">
                      {podcast.title}
                    </div>
                    <div className="truncate text-[12px] text-muted-foreground">
                      {podcast.author}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* СКАЧАННОЕ */}
        {tab === 'downloaded' && (
          <div className="space-y-4">
            {downloads.length === 0 ? (
              <div className="py-16 text-center text-muted-foreground">
                <Download className="mx-auto mb-3 h-12 w-12 opacity-50" />
                <p>Скачанных эпизодов пока нет</p>
                <p className="mt-1 text-xs">
                  Скачать эпизод можно на странице подкаста
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {downloads.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card/60 p-3"
                  >
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-muted">
                      {d.imageUrl ? (
                        <img src={d.imageUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                          <Podcast className="h-6 w-6" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{d.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {d.podcastTitle}
                        {d.duration > 0 ? ` · ${formatDuration(d.duration)}` : ''}
                      </div>
                    </div>
                    <Button
                      size="icon"
                      variant="secondary"
                      onClick={() => void playDownloaded(d)}
                      title="Слушать"
                    >
                      <Play className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => void deletePodcastDownload(d)}
                      title="Удалить скачанное"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
