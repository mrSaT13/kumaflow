import { ChevronLeft, ChevronRight, Loader2, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { BrainCatalog, BrainCatalogCard } from '@/service/brain-catalog'
import { cn } from '@/lib/utils'

/**
 * Каталог волн KFB в стиле «Больше открытий» Яндекс Музыки:
 * заголовок со стрелками, текстовые табы-пилюли (разделы каталога) и
 * ОДНА горизонтальная строка широких цветных карточек-баннеров:
 * сверху подпись «Моя волна …», снизу жирное название пресета, слева play.
 */
const SECTION_LABEL: Record<string, string> = {
  for_you: 'Моя волна',
  mood: 'Моя волна под настроение',
  activity: 'Моя волна под занятие',
  trends: 'Моя волна по характеру',
  discovery: 'Моя волна по жанру',
  decades: 'Моя волна по эпохе',
}

export function BrainCatalogBlock({
  catalog,
  busyId,
  onPlay,
}: {
  catalog: BrainCatalog
  busyId: string | null
  onPlay: (card: BrainCatalogCard) => void
}) {
  const [tab, setTab] = useState<string>(catalog.sections[0]?.id ?? '')
  const section =
    catalog.sections.find((s) => s.id === tab) ?? catalog.sections[0]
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
  }, [section?.id, catalog])

  if (!section || section.cards.length === 0) return null

  const topLabel = SECTION_LABEL[section.id] ?? `Моя волна · ${section.title}`
  const scrollByPage = (dir: -1 | 1) => {
    const el = rowRef.current
    if (!el) return
    el.scrollBy({ left: dir * Math.max(280, el.clientWidth * 0.8), behavior: 'smooth' })
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold tracking-tight">Больше открытий</h2>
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

      <div className="flex flex-wrap items-center gap-1.5">
        {catalog.sections.map((s) => {
          const active = section.id === s.id
          return (
            <button
              key={s.id}
              onClick={() => setTab(s.id)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-[13px] transition-colors',
                active
                  ? 'bg-foreground/[0.08] font-semibold text-foreground dark:bg-white/[0.12]'
                  : 'font-medium text-muted-foreground hover:text-foreground',
              )}
            >
              {s.title}
            </button>
          )
        })}
      </div>

      <div
        ref={rowRef}
        onScroll={updateArrows}
        className="grid snap-x snap-mandatory grid-flow-col gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{
          gridAutoColumns: 'minmax(260px, calc((100% - 1.5rem) / 3))',
        }}
      >
        {section.cards.map((card) => {
          const busy = busyId === card.id
          const disabled = !card.ready || (busyId !== null && !busy)
          return (
            <button
              key={card.id}
              onClick={() => !disabled && onPlay(card)}
              disabled={disabled}
              className={cn(
                'group relative flex h-[74px] snap-start items-center overflow-hidden rounded-[16px] px-4 text-left text-white shadow-sm transition-transform duration-200',
                disabled
                  ? 'cursor-not-allowed opacity-50'
                  : 'hover:scale-[1.015] active:scale-[0.99]',
              )}
              style={{
                background: `linear-gradient(135deg, ${card.palette.from} 0%, ${card.palette.to} 100%)`,
              }}
              title={card.subtitle}
            >
              {/* Мягкий блик как у градиентных карточек Яндекса */}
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
                  {topLabel}
                </span>
                <span className="mt-0.5 block truncate text-[17px] font-bold leading-tight">
                  {card.title}
                </span>
              </span>
              {/* Невидимый балансир слева, чтобы текст оставался по центру */}
              <span className="pointer-events-none h-8 w-8 shrink-0" />
            </button>
          )
        })}
      </div>
    </div>
  )
}
