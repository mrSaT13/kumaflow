/**
 * KumaFlow 1.17.0 — колокольчик уведомлений KFB в шапке.
 *
 * Показывает новинки подписок и прочие уведомления мозга. Ничего не помечает
 * прочитанным само — только по клику. Без подключённого мозга честно объясняет,
 * что показывать нечего.
 */

import { Bell, BellOff, CheckCheck, Loader2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import dayjs from 'dayjs'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/app/components/ui/popover'
import { ScrollArea } from '@/app/components/ui/scroll-area'
import { useBrainStore } from '@/store/brain.store'
import {
  selectUnreadNotifications,
  useNotificationsStore,
} from '@/store/notifications.store'
import { cn } from '@/lib/utils'

const POLL_MS = 2 * 60_000

export function NotificationsBell() {
  const [open, setOpen] = useState(false)
  const enabled = useBrainStore((s) => s.enabled)
  const baseUrl = useBrainStore((s) => s.baseUrl)
  const load = useNotificationsStore((s) => s.load)
  const markRead = useNotificationsStore((s) => s.markRead)
  const items = useNotificationsStore((s) => s.items)
  const loading = useNotificationsStore((s) => s.loading)
  const unread = useNotificationsStore(selectUnreadNotifications)

  const configured = enabled && baseUrl.trim().length > 0

  useEffect(() => {
    if (!configured) return
    load().catch(() => undefined)
    const t = setInterval(() => load(true).catch(() => undefined), POLL_MS)
    return () => clearInterval(t)
  }, [configured, load])

  const sorted = useMemo(
    () =>
      [...items].sort((a, b) => {
        const at = a.created_at ? Date.parse(a.created_at) : 0
        const bt = b.created_at ? Date.parse(b.created_at) : 0
        return bt - at
      }),
    [items],
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="relative p-2 rounded-full hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
          title="Уведомления KFB"
          aria-label="Уведомления"
        >
          <Bell className="w-5 h-5" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-4 text-center">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Bell className="w-4 h-4" />
            Уведомления
            {unread > 0 && (
              <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-red-500/15 text-red-500 font-medium">
                {unread} новых
              </span>
            )}
          </div>
          {unread > 0 && (
            <button
              onClick={() => {
                for (const n of items) if (!n.read_at) void markRead(n.id)
              }}
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
              title="Отметить все прочитанными"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Прочитать
            </button>
          )}
        </div>

        {!configured ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            <BellOff className="w-8 h-8 mx-auto mb-2 opacity-50" />
            KumaFlow Brain не подключён.
            <br />
            Подключите KFB в настройках, чтобы видеть новинки подписок.
          </div>
        ) : loading && sorted.length === 0 ? (
          <div className="px-4 py-8 flex items-center justify-center text-sm text-muted-foreground gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Загрузка…
          </div>
        ) : sorted.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            <BellOff className="w-8 h-8 mx-auto mb-2 opacity-50" />
            Пока нет уведомлений
          </div>
        ) : (
          <ScrollArea className="max-h-[420px]">
            <ul className="divide-y">
              {sorted.map((n) => {
                const tracks = n.meta?.tracks?.length ?? 0
                return (
                  <li key={n.id}>
                    <button
                      onClick={() => {
                        if (!n.read_at) void markRead(n.id)
                      }}
                      className={cn(
                        'w-full text-left px-4 py-3 hover:bg-accent/60 transition-colors',
                        !n.read_at && 'bg-accent/30',
                      )}
                    >
                      <div className="flex items-start gap-2">
                        {!n.read_at && (
                          <span className="mt-1.5 w-2 h-2 rounded-full bg-primary shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium leading-snug line-clamp-2">
                            {n.title}
                          </div>
                          {n.body && (
                            <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                              {n.body}
                            </div>
                          )}
                          <div className="text-[11px] text-muted-foreground/70 mt-1 flex flex-wrap items-center gap-x-2">
                            {n.created_at && (
                              <span>
                                {dayjs(n.created_at).format('DD.MM HH:mm')}
                              </span>
                            )}
                            {tracks > 0 && <span>· {tracks} тр.</span>}
                          </div>
                        </div>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  )
}
