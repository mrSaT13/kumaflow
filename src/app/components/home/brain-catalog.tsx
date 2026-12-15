import { Loader2, Play } from 'lucide-react'
import { useState } from 'react'
import type { BrainCatalog, BrainCatalogCard } from '@/service/brain-catalog'

/**
 * Каталог волн KFB на главной: разделы «Для вас / Настроение / Занятия /
 * Тренды / Открытия / Эпохи» и карточки-пресеты. Тап по карточке запускает
 * волну через мозг (`onPlay`), локальный фолбэк — обычные карточки ниже.
 */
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
  if (!section || section.cards.length === 0) return null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-bold mr-2">Волны</h2>
        {catalog.sections.map((s) => (
          <button
            key={s.id}
            onClick={() => setTab(s.id)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              section.id === s.id
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:text-foreground'
            }`}
          >
            {s.title}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {section.cards.map((card) => {
          const busy = busyId === card.id
          const disabled = !card.ready || (busyId !== null && !busy)
          return (
            <button
              key={card.id}
              onClick={() => !disabled && onPlay(card)}
              disabled={disabled}
              className={`relative aspect-square rounded-2xl overflow-hidden text-left text-white p-4 flex flex-col justify-end transition-transform duration-200 ${
                disabled ? 'opacity-60 cursor-not-allowed' : 'hover:scale-[1.02]'
              }`}
              style={{
                background: `linear-gradient(135deg, ${card.palette.from}, ${card.palette.to})`,
              }}
              title={card.subtitle}
            >
              <div className="absolute top-0 right-0 w-28 h-28 bg-white/10 rounded-full blur-2xl -translate-y-8 translate-x-8" />
              <div className="absolute top-3 right-3">
                {busy ? (
                  <Loader2 className="w-7 h-7 animate-spin opacity-90" />
                ) : (
                  <Play className="w-7 h-7 opacity-80" />
                )}
              </div>
              <div className="relative z-10">
                <div className="font-bold text-base leading-tight mb-1">
                  {card.title}
                </div>
                <div className="text-xs opacity-90 line-clamp-2">
                  {card.subtitle}
                </div>
                <div className="flex flex-wrap gap-1 mt-2">
                  {typeof card.available === 'number' && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/20">
                      {card.available} треков
                    </span>
                  )}
                  {!card.ready && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-black/25">
                      нет данных
                    </span>
                  )}
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
