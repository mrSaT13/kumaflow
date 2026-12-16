/**
 * KumaFlow 1.6.2 — буфер событий мозга
 * Копим play/complete/skip/replay/seek_back/abandon + position_sec,
 * флашим пачкой каждые 20 событий или 30с. Best-effort.
 */

import { reportBrainEvents, type BrainEvent } from './brain-sync'
import { brainBackoffRemainingMs } from './brain-client'
import { isWaveInFlight } from './brain-priority'
import { filterRadioSessionEvents, getRadioSessionContext, getRadioSessionId } from './brain-wave-session'
import { isBrainActive } from '@/store/brain.store'

const buffer: BrainEvent[] = []
let flushTimer: ReturnType<typeof setInterval> | null = null
let lastSeekPos = 0

/**
 * Книги и подкасты не должны загрязнять вкус/историю/рекомендации мозга.
 * ID таких треков запоминаем при загрузке очереди и глушим все события.
 */
const nonMusicTrackIds = new Set<string>()

export function markNonMusicTracks(
  songs: Array<{ id?: string; isAudiobook?: boolean; isPodcast?: boolean; isLocal?: boolean; mediaType?: string }> | undefined | null,
) {
  if (!Array.isArray(songs)) return
  for (const s of songs) {
    if (!s?.id) continue
    const nonMusic =
      !!s.isAudiobook ||
      !!s.isPodcast ||
      s.mediaType === 'podcast' ||
      s.mediaType === 'audiobook' ||
      s.isLocal === true
    if (nonMusic) nonMusicTrackIds.add(s.id)
  }
  if (nonMusicTrackIds.size > 2000) {
    const first = nonMusicTrackIds.values().next().value
    if (first) nonMusicTrackIds.delete(first)
  }
}

export function isNonMusicTrack(id: string): boolean {
  return nonMusicTrackIds.has(id)
}

// Кольцо последних событий для waveContinue (recent_events):
// переживает флаши буфера, чтобы добивка волны знала
// "только что скипнул/завершил". Только клиент, сервер уже умеет.
const RECENT_KEEP = 20
const recentRing: BrainEvent[] = []

// Additive recommendation telemetry. The tracker counts content actually
// progressing, excluding seeks; old callers can still send only base fields.
const sessionId = makeId()
let activeTrackId: string | null = null
let playId: string | null = null
let listenedSeconds = 0
let lastContentTime: number | null = null
let lastPositionSec: number | null = null
let trackDurationSec: number | null = null

function makeId(): string {
  return globalThis.crypto?.randomUUID?.() ??
    `pc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

export function makeBrainId(): string { return makeId() }
export function getBrainSessionId(): string { return sessionId }

function finite(value: number | undefined | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function nonNegative(value: number | undefined | null): number | null {
  const n = finite(value)
  return n === null ? null : Math.max(0, n)
}

function rounded(value: number): number {
  return Math.round(value * 1000) / 1000
}

function startNewPlay(trackId: string, currentTime: number) {
  activeTrackId = trackId
  playId = makeId()
  listenedSeconds = 0
  lastContentTime = currentTime
  lastPositionSec = currentTime
  trackDurationSec = null
}

function readDuration(duration: number | undefined): number | null {
  const d = nonNegative(duration)
  return d !== null && d > 0 ? d : null
}

function readPosition(position: number | undefined): number {
  return nonNegative(position) ?? 0
}

export interface BrainPlaybackSample {
  trackId: string
  currentTime?: number
  duration?: number
  paused?: boolean
  seeking?: boolean
}

function updateDuration(sample: BrainPlaybackSample) {
  const duration = readDuration(sample.duration)
  if (duration !== null) trackDurationSec = duration
}

function updatePosition(sample: BrainPlaybackSample) {
  lastPositionSec = readPosition(sample.currentTime)
  updateDuration(sample)
}

export function noteBrainPlaybackPlay(sample: BrainPlaybackSample): boolean {
  if (isNonMusicTrack(sample.trackId)) return false
  const currentTime = readPosition(sample.currentTime)
  const startedNewTrack = activeTrackId !== sample.trackId
  if (startedNewTrack) startNewPlay(sample.trackId, currentTime)
  lastContentTime = currentTime
  lastPositionSec = currentTime
  updateDuration(sample)
  return startedNewTrack
}

export function noteBrainPlaybackSample(sample: BrainPlaybackSample) {
  if (isNonMusicTrack(sample.trackId)) return
  const currentTime = readPosition(sample.currentTime)
  if (activeTrackId !== sample.trackId) startNewPlay(sample.trackId, currentTime)

  const previousTime = lastContentTime
  if (!sample.paused && !sample.seeking && previousTime !== null) {
    const delta = currentTime - previousTime
    // Ignore seeks, backwards jumps, and large discontinuities. `seeked`
    // separately resets the baseline without counting skipped content.
    if (delta > 0 && delta < 5) listenedSeconds += delta
  }
  lastContentTime = currentTime
  lastPositionSec = currentTime
  updateDuration(sample)
}

export function noteBrainPlaybackEnd(sample: BrainPlaybackSample) {
  if (isNonMusicTrack(sample.trackId)) return
  const currentTime = readPosition(sample.currentTime)
  if (activeTrackId !== sample.trackId) startNewPlay(sample.trackId, currentTime)

  const previousTime = lastContentTime
  if (!sample.seeking && previousTime !== null) {
    const delta = currentTime - previousTime
    if (delta > 0) listenedSeconds += delta
  }
  lastContentTime = currentTime
  lastPositionSec = currentTime
  updateDuration(sample)
}

export function noteBrainPlaybackPause(sample: BrainPlaybackSample) {
  if (isNonMusicTrack(sample.trackId)) return
  if (activeTrackId !== sample.trackId) startNewPlay(sample.trackId, readPosition(sample.currentTime))
  updatePosition(sample)
  lastContentTime = readPosition(sample.currentTime)
}

export function noteBrainPlaybackSeek(sample: BrainPlaybackSample) {
  if (isNonMusicTrack(sample.trackId)) return
  if (activeTrackId !== sample.trackId) startNewPlay(sample.trackId, readPosition(sample.currentTime))
  updatePosition(sample)
  lastContentTime = readPosition(sample.currentTime)
}

export type BrainPlaybackTelemetry = Partial<Pick<
  BrainEvent,
  'play_id' | 'listened_seconds' | 'end_position_sec' | 'track_duration_sec'
>>

export function getBrainPlaybackTelemetry(trackId: string): BrainPlaybackTelemetry {
  if (activeTrackId !== trackId) return {}
  return {
    play_id: playId ?? undefined,
    listened_seconds: rounded(Math.max(0, listenedSeconds)),
    end_position_sec: lastPositionSec ?? undefined,
    track_duration_sec: trackDurationSec ?? undefined,
  }
}

export function getRecentBrainEvents(radioSessionId?: string | null): BrainEvent[] {
  const scopeId = radioSessionId === undefined ? getRadioSessionId() : radioSessionId
  return filterRadioSessionEvents(recentRing.slice(), scopeId)
}

export function queueBrainEvent(e: BrainEvent) {
  if (!isBrainActive()) return
  if (isNonMusicTrack(e.track_id)) return

  const telemetry = activeTrackId === e.track_id ? getBrainPlaybackTelemetry(e.track_id) : {}
  const radio = getRadioSessionContext(e.track_id)
  const radioSupplied = Object.fromEntries(
    Object.entries(radio).filter(([, value]) => value !== undefined),
  ) as Partial<BrainEvent>
  const supplied = Object.fromEntries(
    Object.entries(e).filter(([, value]) => value !== undefined),
  ) as Partial<BrainEvent>
  const event: BrainEvent = {
    track_id: e.track_id,
    action: e.action,
    position_sec: e.position_sec,
    event_source: 'pc-player',
    session_id: sessionId,
    event_id: makeId(),
    timestamp: new Date().toISOString(),
    ...radioSupplied,
    ...telemetry,
    ...supplied,
  }

  event.event_id = event.event_id ?? makeId()
  event.session_id = event.session_id ?? sessionId
  event.play_id = event.play_id ?? makeId()
  event.timestamp = event.timestamp ?? new Date().toISOString()
  event.event_source = event.event_source ?? 'pc-player'

  buffer.push(event)
  recentRing.push(event)
  if (recentRing.length > RECENT_KEEP) {
    recentRing.splice(0, recentRing.length - RECENT_KEEP)
  }
  if (buffer.length >= 20) void flushBrainEvents()
}

export async function flushBrainEvents() {
  if (!isBrainActive() || buffer.length === 0) return
  // Волна важнее телеметрии: свежие события уже едут внутри wave/continue
  // (recent_events), поэтому отдельный POST подождёт, пока волна в полёте
  // или пока мозг просит паузу после 429. Буфер не чистим до отправки.
  if (isWaveInFlight() || brainBackoffRemainingMs() > 0) return
  const batch = buffer.splice(0, buffer.length)
  await reportBrainEvents(batch).catch(() => undefined)
}

export function startBrainFlushLoop() {
  if (flushTimer) return
  flushTimer = setInterval(() => { void flushBrainEvents() }, 30000)
}

/** Детект seek_back: отмотка назад >5с */
export function detectSeekBack(prevPos: number, nextPos: number): boolean {
  const r = prevPos - nextPos > 5
  lastSeekPos = nextPos
  return r
}

/** Удобный репорт seek_back одной строкой (гарды — на вызывателе) */
export function reportSeekBack(
  trackId: string,
  positionSec: number,
  durationSec?: number,
  extra: Partial<BrainEvent> = {},
) {
  noteBrainPlaybackSeek({ trackId, currentTime: positionSec, duration: durationSec })
  queueBrainEvent({
    ...extra,
    track_id: trackId,
    action: 'seek_back',
    position_sec: Math.floor(positionSec),
    end_position_sec: extra.end_position_sec ?? positionSec,
    track_duration_sec: extra.track_duration_sec ?? durationSec,
    reason: extra.reason ?? 'seek_back',
    change_reason: extra.change_reason ?? 'seek_back',
  })
}

export function getLastSeekPos() {
  return lastSeekPos
}
