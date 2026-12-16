import { ChevronLeft, ChevronRight, Loader2, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

export interface GenreCarouselItem {
  value: string
  songCount: number
}

const GRADIENTS = [
  'linear-gradient(135deg, #ef4444 0%, #f87171 55%, #fb923c 100%)',
  'linear-gradient(135deg, #ec4899 0%, #a855f7 55%, #6366f1 100%)',
  'linear-gradient(135deg, #3b82f6 0%, #06b6d4 55%, #14b8a6 100%)',
  'linear-gradient(135deg, #10b981 0%, #22c55e 55%, #84cc16 100%)',
  'linear-gradient(135deg, #f59e0b 0%, #f97316 55%, #ef4444 100%)',
  'linear-gradient(135deg, #a855f7 0%, #8b5cf6 55%, #7c3aed 100%)',
  'linear-gradient(135deg, #64748b 0%, #6b7280 55%, #52525b 100%)',
  'linear-gradient(135deg, #06b6d4 0%, #3b82f6 55%, #4f46e5 100%)',
]

function gradientFor(genre: string): string {
  return GRADIENTS[genre.length % GRADIENTS.length]
}

/**
 * Секция «Жанры» в стиле «Больше открытий»: заголовок со стрелками и
 * ОДНА горизонтальная строка широких цветных карточек-баннеров.
 * Сверху мелкая подпись «Жанр · N треков», снизу жирное название, слева play.
 */
export function GenreCarousel({
  genres,
  busyGenre,
  onPlay,
  onAll,
}: {
  genres: GenreCarouselItem[]
  busyGenre: string | null
  onPlay: (genre: string) => void
  onAll: () => void
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(false)

  const updateArrows = () => {
    const el = rowRef.current
    if (!el) return
    setCanPrev(el.scrollLeft > 4)
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }

  useEffect(() => {
    updateArrows()
  }, [genres.length])

  if (genres.length === 0) return null

  const scrollByPage = (dir: -1 | 1) => {
    const el = rowRef.current
    if (!el) return
    el.scrollBy({
      left: dir * Math.max(280, el.clientWidth * 0.8),
      behavior: 'smooth',
    })
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <button
          onClick={onAll}
          className="flex items-center gap-1 text-xl font-bold tracking-tight transition-opacity hover:opacity-75"
        >
          Жанры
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
                : 'cursor-not-allowed border-foreground/10 text-muted-foreground/40',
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
                : 'cursor-not-allowed border-foreground/10 text-muted-foreground/40',
            )}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={rowRef}
        onScroll={updateArrows}
        className="grid snap-x snap-mandatory grid-flow-col gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{
          gridAutoColumns: 'minmax(260px, calc((100% - 1.5rem) / 3))',
        }}
      >
        {genres.map((genre) => {
          const busy = busyGenre === genre.value
          const disabled = !!busyGenre && !busy
          return (
            <button
              key={genre.value}
              onClick={() => !disabled && onPlay(genre.value)}
              disabled={disabled || busy}
              className={cn(
                'group relative flex h-[74px] snap-start items-center overflow-hidden rounded-[16px] px-4 text-left text-white shadow-sm transition-transform duration-200',
                disabled || busy
                  ? 'cursor-not-allowed opacity-50'
                  : 'hover:scale-[1.015] active:scale-[0.99]',
              )}
              style={{ background: gradientFor(genre.value) }}
              title={genre.value}
            >
              <span
                className="pointer-events-none absolute inset-0 opacity-60"
                style={{
                  background:
                    'linear-gradient(115deg, rgba(255,255,255,0.16) 0%, transparent 42%, rgba(0,0,0,0.12) 100%)',
                }}
              />
              <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/10">
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 fill-white text-white" />
                )}
              </span>
              <span className="relative z-10 mx-auto min-w-0 px-3 text-center">
                <span className="block truncate text-[11px] font-medium leading-tight text-white/80">
                  Жанр{genre.songCount > 0 ? ` · ${genre.songCount} треков` : ''}
                </span>
                <span className="mt-0.5 block truncate text-[17px] font-bold leading-tight">
                  {genre.value}
                </span>
              </span>
              <span className="pointer-events-none h-8 w-8 shrink-0" />
            </button>
          )
        })}
      </div>
    </div>
  )
}
