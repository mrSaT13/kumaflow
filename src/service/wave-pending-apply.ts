/**
 * Pending "apply my-wave pills after current track" commit.
 *
 * Kept in a tiny service so player.store can run it without importing
 * React components. The latest staged selection wins; nothing else is queued.
 */
export type PendingWaveApply = () => void | Promise<void>

let pendingApply: PendingWaveApply | null = null

export function setPendingWaveApply(fn: PendingWaveApply): void {
  pendingApply = fn
}

export function clearPendingWaveApply(): void {
  pendingApply = null
}

export function hasPendingWaveApply(): boolean {
  return pendingApply !== null
}

export async function runPendingWaveApply(): Promise<void> {
  if (!pendingApply) return
  const fn = pendingApply
  pendingApply = null
  try {
    await fn()
  } catch {
    // Changing pills must never stop the next track.
  }
}
