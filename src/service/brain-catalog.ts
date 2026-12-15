/**
 * Каталог готовых волн KFB (`GET /api/wave/catalog`).
 *
 * Карточка — пресет: клиент рисует название/палитру, а по тапу запускает
 * обычный `waveContinue` с параметрами из `card.play.body` (жёсткая эпоха,
 * настроение, метка `card_id` для обучения). Мозг недоступен → каталог пуст,
 * остаются локальные карточки плеера (локальный фолбэк не ломаем).
 */

import { isBrainActive, useBrainStore } from '@/store/brain.store'
import { ensureBrainReady } from './brain-bootstrap'
import { brainGet } from './brain-client'
import { getRecentBrainEvents } from './brain-events'
import { waveContinue, type WaveContinueResult, type WaveSettings } from './brain-wave'

export interface CatalogPlayBody {
  user_id?: string
  count?: number
  card_id?: string
  playlist_name?: string
  rebuild_reason?: string
  settings?: Record<string, string>
  decade?: number
  base_seed?: string
  [key: string]: unknown
}

export interface BrainCatalogCard {
  id: string
  title: string
  subtitle: string
  icon: string
  palette: { from: string; to: string }
  ready: boolean
  available?: number
  play: { method: string; endpoint: string; body: CatalogPlayBody }
  playlist?: { method: string; endpoint: string; body: Record<string, unknown> }
  snapshot?: { id: string; name: string; track_count: number; created_at: string | null }
  name_alternatives?: string[]
}

export interface BrainCatalogSection {
  id: string
  title: string
  cards: BrainCatalogCard[]
}

export interface BrainCatalog {
  ok: boolean
  user_id: string
  version: number
  generated_at: string
  sections: BrainCatalogSection[]
}

/** Активная карточка каталога: нужна Auto-DJ на докрутке, иначе «Волна
 *  2010-е» после первой пачки потеряет эпоху и начнёт играть любые годы. */
export interface ActiveCatalogCard {
  id: string
  title: string
  playlistName: string
  cardId?: string
  decade?: number
  baseSeed?: string
  settings: Record<string, string>
}

const ACTIVE_CARD_KEY = 'kfb-active-card'

export function saveActiveCatalogCard(card: BrainCatalogCard): void {
  try {
    const b = card.play?.body ?? {}
    const ctx: ActiveCatalogCard = {
      id: card.id,
      title: card.title,
      playlistName:
        typeof b.playlist_name === 'string' ? b.playlist_name : `Волна ${card.title}`,
      cardId: typeof b.card_id === 'string' ? b.card_id : undefined,
      decade: typeof b.decade === 'number' ? b.decade : undefined,
      baseSeed: typeof b.base_seed === 'string' ? b.base_seed : undefined,
      settings: (b.settings ?? {}) as Record<string, string>,
    }
    localStorage.setItem(ACTIVE_CARD_KEY, JSON.stringify(ctx))
  } catch {
    /* приватный режим — не критично */
  }
}

export function readActiveCatalogCard(): ActiveCatalogCard | null {
  try {
    const raw = localStorage.getItem(ACTIVE_CARD_KEY)
    if (!raw) return null
    const ctx = JSON.parse(raw) as ActiveCatalogCard
    return ctx && ctx.id ? ctx : null
  } catch {
    return null
  }
}

export function clearActiveCatalogCard(): void {
  try {
    localStorage.removeItem(ACTIVE_CARD_KEY)
  } catch {
    /* ignore */
  }
}

export async function fetchBrainCatalog(): Promise<BrainCatalog | null> {
  if (!isBrainActive()) return null
  const st = useBrainStore.getState()
  const uid = st.userId ?? (await ensureBrainReady())
  if (!uid) return null
  const q = new URLSearchParams({ user_id: uid })
  const res = await brainGet<BrainCatalog>(`/api/wave/catalog?${q.toString()}`)
  return res && Array.isArray(res.sections) ? res : null
}

/**
 * Запустить волну из карточки каталога. Возвращает ответ /wave/continue
 * (треки клиент резолвит в songs сам), либо null при ошибке/пустом ответе.
 */
export async function playBrainCatalogCard(
  card: BrainCatalogCard,
): Promise<WaveContinueResult | null> {
  const b = card.play?.body ?? {}
  const settings = (b.settings ?? {}) as WaveSettings
  const decade = typeof b.decade === 'number' ? b.decade : undefined
  const res = await waveContinue({
    queue: [],
    count: Number(b.count ?? 20) || 20,
    settings,
    excludeIds: [],
    recentEvents: getRecentBrainEvents(),
    rebuildReason: String(b.rebuild_reason ?? 'settings_change'),
    changeReason: 'catalog_card',
    cardId: typeof b.card_id === 'string' ? b.card_id : undefined,
    decade,
    playlistName:
      typeof b.playlist_name === 'string' ? b.playlist_name : `Волна ${card.title}`,
    baseSeed: typeof b.base_seed === 'string' ? b.base_seed : undefined,
  })
  return res && res.tracks?.length ? res : null
}
