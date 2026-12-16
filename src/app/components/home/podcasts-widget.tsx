import { useState } from 'react'
import { ChevronRight, Loader2, Podcast, Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-toastify'
import { useLocalPodcastsStore } from '@/store/local-podcasts.store'
import {
  defaultCatalog,
  type PodcastCatalogItem,
} from '@/service/podcast-catalog'
import { createPodcastFromRSS } from '@/service/podcast-rss-parser'

/**
 * Секция «Подкасты» на главной: если есть подписки — показываем их, иначе
 * стартовый каталог (те же открытые RSS, что в мобильном). Клик по карточке
 * каталога подписывает на фид и открывает эпизоды для прослушивания.
 */
export function PodcastsWidget() {
  const navigate = useNavigate()
  const podcasts = useLocalPodcastsStore((state) => state.podcasts)
  const addPodcast = useLocalPodcastsStore((state) => state.addPodcast)
  const [busyFeed, setBusyFeed] = useState<string | null>(null)

  const catalog = defaultCatalog()

  const openCatalogItem = async (item: PodcastCatalogItem) => {
    if (busyFeed) return
    setBusyFeed(item.feedUrl)
    const toastId = toast.loading(`Загружаем «${item.title}»...`)
    try {
      const local = await createPodcastFromRSS(item.feedUrl)
      if (!podcasts.some((p) => p.rssUrl === local.rssUrl || p.id === local.id)) {
        addPodcast(local)
      }
      toast.update(toastId, {
        render: `Подкаст «${local.title}» добавлен`,
        type: 'success',
        isLoading: false,
        autoClose: 2000,
      })
      navigate(`/library/podcasts/${local.id}`)
    } catch (error) {
      console.error('[PodcastsWidget] subscribe failed:', error)
      toast.update(toastId, {
        render: 'Не удалось загрузить RSS подкаста',
        type: 'error',
        isLoading: false,
        autoClose: 3000,
      })
    } finally {
      setBusyFeed(null)
    }
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <button
          onClick={() => navigate('/library/podcasts')}
          className="flex items-center gap-2 text-xl font-bold transition-opacity hover:opacity-75"
        >
          <Podcast className="h-5 w-5 opacity-70" />
          Подкасты
          <ChevronRight className="h-5 w-5 opacity-60" />
        </button>
        <button
          onClick={() => navigate('/library/podcasts')}
          className="flex items-center gap-1.5 rounded-full border border-foreground/15 px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-foreground/[0.06]"
        >
          <Plus className="h-3.5 w-3.5" />
          Добавить RSS
        </button>
      </div>

      {podcasts.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {podcasts.slice(0, 10).map((podcast) => (
            <button
              key={podcast.id}
              onClick={() => navigate(`/library/podcasts/${podcast.id}`)}
              className="group text-left"
              title={podcast.title}
            >
              <div className="aspect-square overflow-hidden rounded-[14px] bg-muted shadow-sm">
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
              </div>
              <div className="mt-2 truncate text-[13px] font-semibold leading-tight">
                {podcast.title}
              </div>
              <div className="truncate text-[12px] text-muted-foreground">
                {podcast.author}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {catalog.slice(0, 5).map((item) => {
            const busy = busyFeed === item.feedUrl
            return (
              <button
                key={item.id}
                onClick={() => void openCatalogItem(item)}
                disabled={!!busyFeed}
                className="group text-left disabled:opacity-60"
                title={item.title}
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
                </div>
                <div className="mt-2 truncate text-[13px] font-semibold leading-tight">
                  {item.title}
                </div>
                <div className="truncate text-[12px] text-muted-foreground">
                  {item.author}
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
