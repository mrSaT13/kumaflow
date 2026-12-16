/**
 * KumaFlow 1.17.0 — ghost-капсулы каталога волн в hero (порт мобильного
 * `_WaveArcCards` из 3.7.88/3.7.89).
 *
 * Капсулы без подложки: иконка + подпись поверх живой волны. Центральная
 * крупнее, крайние меньше и ниже; снап по карточке, старт — на третьей,
 * как в мобилке. Тап запускает волну карточки.
 */

import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  AudioWaveform,
  Clock,
  CloudRain,
  Crosshair,
  Disc3,
  Flame,
  Footprints,
  Globe,
  Loader2,
  Moon,
  Smile,
  Sparkles,
  TrendingUp,
  Waves,
} from 'lucide-react'
import { cn } from '@/lib/utils'

export interface WaveCapsuleItem {
  id: string
  title: string
  subtitle?: string
  icon?: string
  ready?: boolean
  palette: { from: string; to: string }
}

const SLOT = 112

const CODE_ICONS: Record<string, typeof Waves> = {
  wave: Waves,
  target: Crosshair,
  mood: Smile,
  activity: Footprints,
  trend: TrendingUp,
  globe: Globe,
  disc: Disc3,
  clock: Clock,
  decade: Disc3,
  sparkle: Sparkles,
  fire: Flame,
  night: Moon,
  rain: CloudRain,
  beat: Activity,
}

function iconFor(item: WaveCapsuleItem) {
  const byCode = item.icon ? CODE_ICONS[item.icon.toLowerCase()] : undefined
  if (byCode) return byCode
  const t = item.title.toLowerCase()
  if (/ноч|night|сон/.test(t)) return Moon
  if (/груст|меланх|печал|sad/.test(t)) return CloudRain
  if (/энерг|спорт|трениров|workout/.test(t)) return Flame
  if (/спокой|chill|relax|отдых/.test(t)) return Waves
  if (/тренд|популяр|trend/.test(t)) return TrendingUp
  if (/настроен|mood/.test(t)) return Smile
  return AudioWaveform
}

export function WaveArcCapsules({
  items,
  busyId,
  onPlay,
  dark = true,
  className,
}: {
  items: WaveCapsuleItem[]
  busyId?: string | null
  onPlay: (item: WaveCapsuleItem) => void
  dark?: boolean
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [center, setCenter] = useState(0)
  const didInit = useRef(false)

  /* Старт на третьей капсуле — как в мобильном hero. */
  useEffect(() => {
    const el = ref.current
    if (!el || didInit.current || items.length === 0) return
    didInit.current = true
    const index = Math.min(2, items.length - 1)
    el.scrollLeft = index * SLOT - el.clientWidth / 2 + SLOT / 2
    setCenter(index)
  }, [items.length])

  const handleScroll = () => {
    const el = ref.current
    if (!el) return
    const mid = el.scrollLeft + el.clientWidth / 2
    setCenter(Math.round((mid - SLOT / 2) / SLOT))
  }

  if (items.length === 0) return null

  return (
    <div
      ref={ref}
      onScroll={handleScroll}
      className={cn(
        'flex snap-x snap-mandatory gap-0 overflow-x-auto overflow-y-hidden px-6 scrollbar-hide',
        className,
      )}
      style={{ scrollBehavior: 'smooth' }}
    >
      {items.map((item, index) => {
        const Icon = iconFor(item)
        const dist = Math.min(2, Math.abs(index - center))
        const scale = 1 - 0.12 * dist
        const busy = busyId === item.id
        const disabled = item.ready === false || (!!busyId && !busy)
        return (
          <button
            key={item.id}
            onClick={() => !disabled && onPlay(item)}
            disabled={disabled}
            className={cn(
              'group relative flex shrink-0 snap-center flex-col items-center justify-between rounded-t-full transition-[transform,opacity] duration-300 ease-out',
              disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer',
            )}
            style={{
              width: SLOT,
              height: 150,
              transform: `translateY(${dist * 8}px) scale(${scale})`,
            }}
            title={item.subtitle || item.title}
          >
            <span
              className="mt-3 flex h-11 w-11 items-center justify-center"
              style={{ color: dark ? 'rgba(255,255,255,0.94)' : 'rgba(17,17,17,0.9)' }}
            >
              {busy ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <Icon className="h-6 w-6" strokeWidth={2.2} />
              )}
            </span>
            <span
              className="mb-3 line-clamp-2 max-w-[96px] text-center text-[13px] font-bold leading-tight"
              style={{
                color: dark ? 'rgba(255,255,255,0.97)' : 'rgba(17,17,17,0.92)',
                textShadow: dark
                  ? '0 1px 8px rgba(0,0,0,0.35)'
                  : '0 1px 8px rgba(255,255,255,0.5)',
              }}
            >
              {item.title}
            </span>
          </button>
        )
      })}
    </div>
  )
}
