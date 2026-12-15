/**
 * KumaFlow 1.6.2 — Brain как источник SmartAutoDJ (с фолбеком на локальный ML).
 * Очередь и управление общие, мозг только докладывает треки.
 */

import { isBrainActive, isBrainConfigured, getBrainMode } from '@/store/brain.store'
import { subsonic } from '@/service/subsonic'
import { readActiveCatalogCard } from './brain-catalog'
import { mapWaveSettings, waveContinue, waveNeedsRefill } from './brain-wave'
import { getRecentBrainEvents } from './brain-events'
import { isStaleWaveContext } from './wave-context'
import type { ISong } from '@/types/responses/song'
import type { BrainSkipReason } from '@/types/generation'

/** Кэш несматченных external_id: мозг не должен возвращать их по кругу. */
const missingCache = new Set<string>()
export function noteBrainMissing(ids: string[]): void {
  for (const id of ids) if (id) missingCache.add(id)
  // кап чтобы не рос бесконечно
  if (missingCache.size > 500) {
    const arr = [...missingCache].slice(-500)
    missingCache.clear()
    for (const id of arr) missingCache.add(id)
  }
}

function songKey(s: ISong): string {
  const a = (s.artist ?? '').toLowerCase().trim()
  const t = (s.title ?? '').toLowerCase().trim()
  return `${a} — ${t}`
}

export interface BrainAutoDJResult {
  songs: ISong[]
  fromBrain: boolean
  excludeIds: string[]
  /**
   * Почему мозг не отдал треки. Заполняется всегда — и когда отдал,
   * тогда 'no-tracks'. Без этого «мозг не сработал» и «мозг не настроен»
   * выглядели в логе одинаково.
   */
  reason: BrainSkipReason | null
}

/** Заготовка пустого ответа с причиной. */
function skipped(reason: BrainSkipReason, excludeIds: string[] = []): BrainAutoDJResult {
  return { songs: [], fromBrain: false, excludeIds, reason }
}

/**
 * Найти локальный трек для выдачи KFB.
 *
 * Раньше здесь был только `poolByExternalId.get(ext)`, а Map собирался из
 * ТЕКУЩЕЙ очереди. Любой новый трек KFB не находился и попадал в
 * `missingCache` — то есть навсегда запрещался к повторной выдаче. Догонка
 * после этого всегда шла локальным ML и крутила одних и тех же артистов.
 *
 * Теперь: очередь проверяем первой (бесплатно), иначе честно спрашиваем
 * Navidrome по `external_id`/`track_id`. В `missingCache` попадают только id,
 * которые Navidrome реально не отдал.
 */
async function resolveBrainTrack(
  track: { track_id: string; external_id?: string },
  pool: Map<string, ISong>,
): Promise<ISong | null> {
  const ids = Array.from(
    new Set(
      [track.external_id, track.track_id].filter(
        (value): value is string => typeof value === 'string' && value.length > 0,
      ),
    ),
  )
  for (const id of ids) {
    const local = pool.get(id)
    if (local) return local
  }
  for (const id of ids) {
    try {
      const fetched = await subsonic.songs.getSong(id)
      if (fetched?.id) return fetched
    } catch {
      // external_id может быть внутренним uuid KFB — пробуем следующий id.
    }
  }
  return null
}

/**
 * Пробуем добрать треки из мозга. Возвращаем ISong из локального пула по external_id.
 * Несовпавшие external_id отдаём в excludeIds чтобы мозг их больше не предлагал.
 */
export async function tryBrainAutoDJ(opts: {
  queue: ISong[]
  current: ISong | null
  count: number
  poolByExternalId: Map<string, ISong>
  /** Сколько треков осталось ПОСЛЕ текущего. Именно это дозапрашивает волну. */
  remainingAfterCurrent: number
  waveSettings?: Record<string, unknown>
}): Promise<BrainAutoDJResult> {
  // Порядок важен: сначала различаем «настройки нет» и «право отобрано флагом».
  if (!isBrainConfigured()) return skipped('off')
  if (!isBrainActive()) return skipped(getBrainMode() === 'local' ? 'mode-local' : 'off')
  try {
    // Раньше сюда передавался opts.queue.length в оба аргумента, то есть
    // waveNeedsRefill проверял queueLength <= 5. При очереди длиннее 5 треков
    // мозг не вызывался ВООБЩЕ — brain был мёртвым кодом в авто-миксе.
    if (!waveNeedsRefill(opts.queue.length, opts.remainingAfterCurrent)) {
      return skipped('not-refill')
    }
    // Докрутка волны из карточки каталога («Волна 2010-е» и т.п.) обязана
    // сохранять её пресет: эпоху, пилюли и card_id. Иначе после первой пачки
    // жёсткий фильтр пропал бы и заиграли любые годы.
    const activeCard = readActiveCatalogCard()
    const res = await waveContinue({
      queue: opts.queue.map((s) => s.id),
      currentTrackId: opts.current?.id ?? null,
      count: Math.min(20, Math.max(10, opts.count)),
      settings: activeCard
        ? (activeCard.settings as typeof opts.waveSettings)
        : mapWaveSettings(opts.waveSettings ?? {}),
      excludeIds: [...missingCache],
      // Поведенческий контекст: мозг учтёт свежие скипы/завершения при докрутке
      recentEvents: getRecentBrainEvents(),
      rebuildReason: 'auto_refill',
      changeReason: 'auto_refill',
      cardId: activeCard?.cardId,
      decade: activeCard?.decade,
      playlistName: activeCard?.playlistName,
      baseSeed: activeCard?.baseSeed,
    })
    if (!res || res.tracks.length === 0) return skipped('no-tracks')
    // Пока считалась волна, юзер мог сменить пилюли (morph). Ответ запрошен
    // в старом контексте — применять его нельзя: он вернёт «Боевое» сразу
    // после свежего «Спокойного».
    if (isStaleWaveContext(res.context_version)) return skipped('stale-context')
    // Резолвим пачку параллельно: 20 треков — это 20 обычных getSong, не
    // больше, чем клиент и так делает при старте волны.
    const resolved = await Promise.all(
      res.tracks.map((track) => resolveBrainTrack(track, opts.poolByExternalId)),
    )
    const songs: ISong[] = []
    const missingIds: string[] = []
    const seenKeys = new Set(opts.queue.map(songKey))
    if (opts.current) seenKeys.add(songKey(opts.current))
    for (let i = 0; i < res.tracks.length; i++) {
      const local = resolved[i]
      if (!local) {
        const track = res.tracks[i]
        missingIds.push(track.external_id || track.track_id)
        continue
      }
      // Дедуп и по id, и по «артист — название»: одна песня под двумя
      // row id не должна попасть в очередь дважды.
      if (songs.some((s) => s.id === local.id)) continue
      const k = songKey(local)
      if (seenKeys.has(k)) continue
      seenKeys.add(k)
      songs.push(local)
    }
    // В чёрный список — только то, что Navidrome реально не отдал. Промах
    // по текущей очереди больше не считается промахом по библиотеке.
    if (missingIds.length > 0) noteBrainMissing(missingIds)
    if (songs.length === 0) return skipped('unmatched', missingIds)
    return {
      songs: songs.slice(0, opts.count),
      fromBrain: true,
      excludeIds: missingIds,
      reason: null,
    }
  } catch {
    return skipped('error')
  }
}
