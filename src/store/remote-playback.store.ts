/**
 * Баннер «Продолжить с другого устройства».
 *
 * Store намеренно НЕ персистится: крестик скрывает баннер до следующего
 * запуска плеера (перезапуск процесса = новый module-level store = покажем
 * снова). Раньше баннер висел плавающим тостом в player.tsx и возвращался
 * через 30 секунд после dismiss — теперь он живёт в hero и слушается один раз.
 */
import { create } from 'zustand'

import type { WaveResumeTrack } from '@/service/brain-wave'

export interface RemotePlayback {
  track: WaveResumeTrack
  positionSec: number
  device: string | null
  ageSec: number | null
  queue: string[]
}

interface RemotePlaybackState {
  remote: RemotePlayback | null
  dismissedThisSession: boolean
  setRemote: (remote: RemotePlayback | null) => void
  dismiss: () => void
}

export const useRemotePlaybackStore = create<RemotePlaybackState>((set) => ({
  remote: null,
  dismissedThisSession: false,
  setRemote: (remote) =>
    set((s) => (s.dismissedThisSession ? { remote: null } : { remote })),
  dismiss: () => set({ remote: null, dismissedThisSession: true }),
}))
