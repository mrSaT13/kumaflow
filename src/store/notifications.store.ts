/**
 * KumaFlow 1.17.0 — состояние уведомлений мозга для колокольчика.
 * Источник — `/api/notifications` (см. service/brain-notifications.ts).
 */

import { devtools } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { createWithEqualityFn } from 'zustand/traditional'
import type { BrainNotification } from '@/service/brain-library-sync'
import {
  fetchBrainNotifications,
  markBrainNotificationRead,
} from '@/service/brain-notifications'

export interface NotificationsState {
  items: BrainNotification[]
  loading: boolean
  loadedAt: number | null
  error: string | null
  load: (force?: boolean) => Promise<void>
  markRead: (id: string) => Promise<void>
}

const FRESH_MS = 30_000

export const useNotificationsStore = createWithEqualityFn<NotificationsState>()(
  devtools(
    immer((set, get) => ({
      items: [],
      loading: false,
      loadedAt: null,
      error: null,
      load: async (force = false) => {
        const { loading, loadedAt } = get()
        if (loading) return
        if (!force && loadedAt && Date.now() - loadedAt < FRESH_MS) return
        set((s) => {
          s.loading = true
          s.error = null
        })
        try {
          const items = await fetchBrainNotifications(50)
          set((s) => {
            s.items = items
            s.loadedAt = Date.now()
          })
        } catch (e) {
          set((s) => {
            s.error = e instanceof Error ? e.message : 'Не удалось загрузить'
          })
        } finally {
          set((s) => {
            s.loading = false
          })
        }
      },
      markRead: async (id) => {
        set((s) => {
          const n = s.items.find((x) => x.id === id)
          if (n && !n.read_at) n.read_at = new Date().toISOString()
        })
        await markBrainNotificationRead(id)
      },
    })),
    { name: 'notifications_store' },
  ),
)

/** Непрочитанные — для бейджа на колокольчике. */
export function selectUnreadNotifications(state: NotificationsState) {
  let count = 0
  for (const n of state.items) if (!n.read_at) count++
  return count
}
