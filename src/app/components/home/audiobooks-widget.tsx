import { useQuery } from '@tanstack/react-query'
import { BookOpen, ChevronRight } from 'lucide-react'
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { getAudiobookshelfApi, type Audiobook } from '@/service/audiobookshelf-api'
import { useAudiobookshelf } from '@/store/audiobookshelf.store'

/**
 * Виджет «Продолжить слушать · Книги» на главной — как в мобильном 3.7.86.
 * Показывается автоматически, если Audiobookshelf активен локально или
 * интеграция включена на KumaFlow Brain.
 */
export function AudiobooksWidget() {
  const navigate = useNavigate()
  const { config, brainAvailable, refreshBrainAvailability } = useAudiobookshelf()
  const localReady =
    config.enabled && config.isConnected && !!config.url && !!config.apiKey
  const available = localReady || brainAvailable

  useEffect(() => {
    void refreshBrainAvailability()
  }, [])

  const { data: books = [] } = useQuery<Audiobook[]>({
    queryKey: ['home-audiobooks-continue', localReady ? 'local' : 'brain'],
    enabled: available,
    staleTime: 1000 * 60,
    queryFn: async () => {
      try {
        return await getAudiobookshelfApi().getContinueListening()
      } catch {
        return []
      }
    },
  })

  if (!available || books.length === 0) return null

  return (
    <div>
      <button
        onClick={() => navigate('/audiobooks')}
        className="mb-4 flex items-center gap-2 text-xl font-bold transition-opacity hover:opacity-75"
      >
        <BookOpen className="h-5 w-5 opacity-70" />
        Продолжить слушать · Книги
        <ChevronRight className="h-5 w-5 opacity-60" />
      </button>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {books.slice(0, 5).map((book) => {
          const pct = Math.max(0, Math.min(100, book.progress?.percentage || 0))
          return (
            <button
              key={book.id}
              onClick={() => navigate(`/audiobooks/${book.id}`)}
              className="group flex items-center gap-3 rounded-2xl border border-border/60 bg-card/70 p-2.5 text-left shadow-sm transition-all hover:bg-card hover:shadow-md"
              title={book.title}
            >
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-muted">
                {book.coverUrl ? (
                  <img
                    src={book.coverUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                    <BookOpen className="h-6 w-6" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-bold leading-tight">
                  {book.title}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {book.author}
                </div>
                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-foreground/10">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
