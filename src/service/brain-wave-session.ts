/**
 * Stable recommendation session + batch identity.
 *
 * P2a/P2b are additive: legacy callers can omit every field. One radio session
 * groups rendered batches and feedback; app-session ids remain separate.
 */

export interface RadioSessionContext {
  radio_session_id?: string
  batch_id?: string
  sequence?: number
  rendered_position?: number
}

interface RadioTrackContext extends RadioSessionContext {
  track_id: string
}

interface RadioSessionState {
  id: string
  source: string
  started_at: string
  sequence: number
  current_batch_id?: string
  radio_started_emitted: boolean
  tracks: Map<string, RadioSessionContext>
}

let current: RadioSessionState | null = null

function makeId(): string {
  return globalThis.crypto?.randomUUID?.() ??
    `rad-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

function scalar(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

export function startBrainRadioSession(source: string = 'my-wave'): string {
  // Starting another wave ends the previous one; queued events are flushed.
  endBrainRadioSession()
  current = {
    id: `rad-${makeId()}`,
    source: source.slice(0, 32),
    started_at: new Date().toISOString(),
    sequence: 0,
    radio_started_emitted: false,
    tracks: new Map(),
  }
  return current.id
}

export function endBrainRadioSession(): string | null {
  const id = current?.id ?? null
  current = null
  if (id) {
    // Dynamic import avoids a brain-events <-> session module cycle.
    void import('./brain-events')
      .then(({ flushBrainEvents }) => flushBrainEvents())
      .catch(() => undefined)
  }
  return id
}

export function getRadioSessionId(): string | null {
  return current?.id ?? null
}

export function isRadioSessionActive(): boolean {
  return current !== null
}

export function getRadioSessionContext(trackId?: string | null): RadioSessionContext {
  if (!current) return {}
  const radioSessionId = current.id
  if (trackId) {
    const track = current.tracks.get(trackId)
    return track
      ? { radio_session_id: radioSessionId, ...track }
      : { radio_session_id: radioSessionId }
  }
  return {
    radio_session_id: radioSessionId,
    batch_id: current.current_batch_id,
    sequence: current.current_batch_id ? current.sequence : undefined,
  }
}

export function nextBrainBatch(): RadioSessionContext {
  if (!current) return {}
  current.sequence += 1
  current.current_batch_id = `${current.id}:batch-${current.sequence}`
  return getRadioSessionContext()
}

export function registerRadioSessionTracks(
  batch: RadioSessionContext,
  tracks: Array<{
    track_id?: string | null
    id?: string | null
    external_id?: string | null
    rendered_position?: number | null
    renderedPosition?: number | null
    rendered?: number | null
    rank?: number | null
  }>,
): void {
  if (!current) return
  const radioSessionId = current.id
  const batchId = batch.batch_id
  if (!batchId) return
  const sequence = scalar(batch.sequence)
  tracks.forEach((track, index) => {
    const renderedPosition = scalar(track.rendered_position)
      ?? scalar(track.renderedPosition)
      ?? scalar(track.rendered)
      ?? scalar(track.rank)
      ?? index
    const keys = [track.track_id, track.id, track.external_id]
      .map((key) => typeof key === 'string' ? key : '')
      .filter(Boolean)
    for (const key of keys) {
      current?.tracks.set(key, {
        radio_session_id: radioSessionId,
        batch_id: batchId,
        sequence,
        rendered_position: renderedPosition,
      })
    }
  })
}

/** First trackStarted after a session start also carries radioStarted. */
export function takeRadioStartedReason(): 'radioStarted' | null {
  if (!current || current.radio_started_emitted) return null
  current.radio_started_emitted = true
  return 'radioStarted'
}

/** Keep only current-session events; events without radio_session_id are legacy. */
export function filterRadioSessionEvents<T extends { radio_session_id?: string }>(
  events: T[],
  radioSessionId?: string | null,
): T[] {
  return (events || []).filter((event) => {
    const eventSessionId = event?.radio_session_id ??
      (event as { radioSessionId?: string } | null)?.radioSessionId
    if (!eventSessionId) return true
    return !!radioSessionId && eventSessionId === radioSessionId
  })
}

export type { RadioTrackContext }
