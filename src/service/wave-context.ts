/**
 * Версия контекста волны — защита от гонки morph / auto_refill.
 *
 * Модуль без зависимостей от React: синхронное чтение нужно и вне компонентов
 * (brain-autodj.ts). Store намеренно НЕ персистится — версия и флаг живут пока
 * жив процесс плеера.
 *
 * Каждый реальный выбор пилюль (успешный PUT настроек) увеличивает версию.
 * Ответ waveContinue несёт версию, с которой он был запрошен; если к моменту
 * применения версия сменилась — ответ выбрасывается.
 *
 * Зачем не AbortController: обрыв HTTP не останавливает вычисление на сервере,
 * а повтор создал бы ещё одно. Дешевле принять ответ и не применить его
 * (serialization в brain-wave.ts уже даёт latest-wins).
 */
import { create } from 'zustand'

interface WaveContextState {
  version: number
  /** True, пока открыта шторка «Настроить Мою волну» — AutoDJ молчит. */
  settingsChanging: boolean
  bump: () => void
  setSettingsChanging: (value: boolean) => void
}

export const useWaveContextStore = create<WaveContextState>((set) => ({
  version: 0,
  settingsChanging: false,
  bump: () => set((s) => ({ version: s.version + 1 })),
  setSettingsChanging: (value) => set({ settingsChanging: value }),
}))

export function currentWaveContextVersion(): number {
  return useWaveContextStore.getState().version
}

export function bumpWaveContext(): number {
  useWaveContextStore.getState().bump()
  return currentWaveContextVersion()
}

export function isWaveSettingsChanging(): boolean {
  return useWaveContextStore.getState().settingsChanging
}

export function setWaveSettingsChanging(value: boolean): void {
  useWaveContextStore.getState().setSettingsChanging(value)
}

/** Реактивная подписка для компонентов/хуков (AutoDJ должен проснуться). */
export function useWaveSettingsChanging(): boolean {
  return useWaveContextStore((s) => s.settingsChanging)
}

/** Ответ, запрошенный до смены пилюль, применять нельзя. */
export function isStaleWaveContext(v: number | null | undefined): boolean {
  return v == null || v !== currentWaveContextVersion()
}
