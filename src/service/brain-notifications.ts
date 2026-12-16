/**
 * KumaFlow 1.17.0 — уведомления мозга для колокольчика в шапке.
 *
 * Тот же источник, что и у тостов Library Sync (`/api/notifications`), но
 * здесь ничего не помечаем прочитанным автоматически: пользователь сам решает,
 * что прочитано. Пока мозг не подключён или не активирован — тихо возвращаем
 * пусто, локальная часть плеера работает как раньше.
 */

import { brainGet, brainPost, isBrainConfigured } from './brain-client'
import { ensureBrainReady } from './brain-bootstrap'
import { isBrainActive, useBrainStore } from '@/store/brain.store'
import type { BrainNotification } from './brain-library-sync'

export type { BrainNotification }

export async function brainNotificationsReady(): Promise<boolean> {
  return isBrainActive() && isBrainConfigured()
}

export async function fetchBrainNotifications(
  limit = 50,
): Promise<BrainNotification[]> {
  if (!(await brainNotificationsReady())) return []
  const stored = useBrainStore.getState().userId
  const uid = stored || (await ensureBrainReady().catch(() => null))
  const qs = uid
    ? `/api/notifications/?user_id=${encodeURIComponent(uid)}&limit=${limit}`
    : `/api/notifications/?limit=${limit}&all=true`
  const data = await brainGet<{ notifications?: BrainNotification[] }>(qs).catch(
    () => null,
  )
  return (data?.notifications ?? []).filter((n) => n && n.id)
}

export async function markBrainNotificationRead(id: string): Promise<void> {
  if (!(await brainNotificationsReady())) return
  await brainPost(
    `/api/notifications/${encodeURIComponent(id)}/read`,
    {},
  ).catch(() => null)
}

export async function markAllBrainNotificationsRead(
  ids: string[],
): Promise<void> {
  await Promise.all(ids.map((id) => markBrainNotificationRead(id)))
}
