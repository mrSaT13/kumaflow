/**
 * KumaFlow 1.6.2 — Brain store
 * Тумблер + URL + Bearer-токен (BRAIN_API_TOKEN). По умолчанию ВЫКЛ.
 */

import { devtools, persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { createWithEqualityFn } from 'zustand/traditional'

/**
 * Кто принимает решение о выдаче.
 *
 * 'brain'  — мозг решает там, куда он подключён (AutoDJ, «Моя волна»),
 *            локальный ML — на остальных поверхностях. Это то же поведение,
 *            что было до появления флага, поэтому он такой по умолчанию.
 * 'local'  — интеграция настроена, но решения принимает локальный ML.
 *            Нужен как честный A/B-рычаг: переключил и сравнил.
 */
export type BrainMode = 'brain' | 'local'

/** Диагностика последней выдачи волны — для теста setting* контракта. */
export interface BrainWaveSeed {
  type?: string
  tag?: string
  value?: string
}

export interface BrainWaveMeta {
  at: string | null
  settings_changed?: boolean
  changed_keys?: string[]
  accepted_seeds?: BrainWaveSeed[]
  serialized_seed?: string[]
  rebuild?: boolean
  rebuild_reason?: string | null
  id_for_from?: string | null
  seeds?: string[]
}

export interface BrainState {
  enabled: boolean
  /** 'brain' — мозг авторитетен, 'local' — решения принимает локальный ML. */
  mode: BrainMode
  baseUrl: string
  /** Резервный URL KFB: при сетевой ошибке/5xx клиент сам переключается. */
  altBaseUrl: string
  token: string
  userId: string | null
  /** Метка профиля от мозга: ISO-строка (wave.py отдаёт datetime, не число). */
  profileVersion: string | null
  /** Последний ответ /api/wave/continue ( setting* / rebuild / seeds ). */
  lastWave: BrainWaveMeta | null
  lastSyncAt: string | null
  lastPublishAt: string | null
  lastPublishOk: boolean | null
  lastPublishError: string | null
  /** Автосинк вкусов в фоне (вкл по умолчанию, если мозг добавлен). */
  autoSync: boolean
  setEnabled: (v: boolean) => void
  setMode: (v: BrainMode) => void
  setBaseUrl: (v: string) => void
  setAltBaseUrl: (v: string) => void
  setToken: (v: string) => void
  setUserId: (v: string | null) => void
  setProfileVersion: (v: string | null) => void
  setLastWave: (v: BrainWaveMeta | null) => void
  setLastSyncAt: (v: string | null) => void
  setLastPublish: (at: string | null, ok: boolean | null, err: string | null) => void
  setAutoSync: (v: boolean) => void
}

export const useBrainStore = createWithEqualityFn<BrainState>()(
  persist(
    devtools(
      immer((set) => ({
        enabled: false,
        mode: 'brain',
        baseUrl: '',
        altBaseUrl: '',
        token: '',
        userId: null,
        profileVersion: null,
        lastWave: null,
        lastSyncAt: null,
        lastPublishAt: null,
        lastPublishOk: null,
        lastPublishError: null,
        autoSync: true,
        setEnabled: (v) => set((s) => { s.enabled = v }),
        setMode: (v) => set((s) => { s.mode = v }),
        setBaseUrl: (v) => set((s) => { s.baseUrl = v.trim() }),
        setAltBaseUrl: (v) => set((s) => { s.altBaseUrl = v.trim() }),
        setToken: (v) => set((s) => { s.token = v.trim() }),
        setUserId: (v) => set((s) => { s.userId = v }),
        setProfileVersion: (v) => set((s) => { s.profileVersion = v }),
        setLastWave: (v) => set((s) => { s.lastWave = v }),
        setLastSyncAt: (v) => set((s) => { s.lastSyncAt = v }),
        setAutoSync: (v) => set((s) => { s.autoSync = v }),
        setLastPublish: (at, ok, err) => set((s) => {
          s.lastPublishAt = at
          s.lastPublishOk = ok
          s.lastPublishError = err
        }),
      })),
      { name: 'brain_store_dev' },
    ),
    {
      name: 'brain_store',
      version: 5,
      // mode появился в v3. В v2 поля не было, и поведение было ровно как при
      // mode === 'brain', поэтому для старых записей ставим 'brain', а не 'local':
      // иначе перезапуск молча откатил бы авторитет мозга.
      // v4: profileVersion стал строкой (мозг отдаёт ISO-метку времени),
      // в старых записях было число — приводим к null, чтобы поле не врало.
      // v5: добавлена диагностика последней выдачи волны (lastWave).
      migrate: (persisted) => {
        const s = (persisted ?? {}) as Partial<BrainState>
        return {
          ...s,
          mode: s.mode === 'local' ? 'local' : 'brain',
          altBaseUrl: typeof s.altBaseUrl === 'string' ? s.altBaseUrl : '',
          profileVersion:
            typeof s.profileVersion === 'string' ? s.profileVersion : null,
          lastWave: s.lastWave ?? null,
        } as BrainState
      },
    },
  ),
)

/** Режим из localStorage. Читаем напрямую — минуя второй HMR-экземпляр модуля. */
export function getBrainMode(): BrainMode {
  try {
    const raw = localStorage.getItem('brain_store')
    if (!raw) return 'brain'
    const s = JSON.parse(raw)?.state ?? {}
    return s.mode === 'local' ? 'local' : 'brain'
  } catch {
    return 'brain'
  }
}

/**
 * Интеграция активна И мозгу отдано право решать.
 * mode === 'local' — настройка есть, но решения принимает локальный ML.
 */
export function isBrainActive(): boolean {
  try {
    const raw = localStorage.getItem('brain_store')
    if (!raw) return false
    const s = JSON.parse(raw)?.state ?? {}
    if (s.mode === 'local') return false
    return !!s.enabled && !!(s.baseUrl ?? '').trim()
  } catch {
    return false
  }
}

/** Интеграция настроена, даже если право решения отобрано флагом mode. */
export function isBrainConfigured(): boolean {
  try {
    const raw = localStorage.getItem('brain_store')
    if (!raw) return false
    const s = JSON.parse(raw)?.state ?? {}
    return !!s.enabled && !!(s.baseUrl ?? '').trim()
  } catch {
    return false
  }
}
