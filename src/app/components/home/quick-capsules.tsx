import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface QuickCapsuleItem {
  id: string
  title: string
  subtitle: string
  covers: ReactNode
  active?: boolean
  onClick: () => void
}

/**
 * Капсулы быстрого доступа под hero — стиль Яндекс Музыки: скруглённая
 * плашка с наложенными обложками слева, жирным названием и подписью справа.
 * Выбранная капсула получает заливку, остальные прозрачные.
 */
export function QuickCapsules({
  items,
  className,
}: {
  items: QuickCapsuleItem[]
  className?: string
}) {
  if (items.length === 0) return null
  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      {items.map((item) => (
        <button
          key={item.id}
          onClick={item.onClick}
          className={cn(
            'flex items-center gap-3 rounded-full py-2 pl-2.5 pr-5 text-left transition-colors',
            item.active
              ? 'bg-foreground/[0.07] dark:bg-white/10'
              : 'hover:bg-foreground/[0.05] dark:hover:bg-white/[0.06]',
          )}
        >
          <span className="flex shrink-0 items-center -space-x-2.5">{item.covers}</span>
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-bold leading-tight">
              {item.title}
            </span>
            <span className="block truncate text-[12px] leading-tight text-muted-foreground">
              {item.subtitle}
            </span>
          </span>
        </button>
      ))}
    </div>
  )
}

/** Круглые обложки для капсулы (1–2 штуки), с фолбэком на иконку/градиент. */
export function CapsuleCover({
  src,
  gradient,
  icon,
}: {
  src?: string | null
  gradient?: string
  icon?: ReactNode
}) {
  return (
    <span
      className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-background shadow-sm"
      style={{ background: gradient || 'linear-gradient(135deg,#6d5efc,#a855f7)' }}
    >
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        icon
      )}
    </span>
  )
}
