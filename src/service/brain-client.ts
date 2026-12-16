/**
 * KumaFlow 1.6.2 — Brain client (KumaFlow Brain, FastAPI)
 * Base URL + Bearer token (BRAIN_API_TOKEN / DB-токены со скоупами).
 * Пусто = доверенная LAN. Все вызовы best-effort с backoff.
 */

import { useBrainStore } from '@/store/brain.store'

export interface BrainConfig {
  baseUrl: string
  altBaseUrl: string
  token: string
}

function normalizeBase(url: string | undefined | null): string {
  return (url ?? '').trim().replace(/\/+$/, '')
}

function getConfig(): BrainConfig {
  try {
    const raw = localStorage.getItem('brain_store')
    if (raw) {
      const parsed = JSON.parse(raw)
      const s = parsed?.state ?? parsed
      return {
        baseUrl: normalizeBase(s.baseUrl),
        altBaseUrl: normalizeBase(s.altBaseUrl),
        token: (s.token ?? '').trim(),
      }
    }
  } catch { /* ignore */ }
  return { baseUrl: '', altBaseUrl: '', token: '' }
}

/** Порядок URL для failover: основной, затем резервный (без дублей). */
function baseUrls(): string[] {
  const { baseUrl, altBaseUrl } = getConfig()
  return [...new Set([baseUrl, altBaseUrl].filter(Boolean))]
}

/**
 * Рабочий URL становится основным, старый уходит в резерв — переключение
 * в обе стороны (порт мобильного `promoteBaseUrl`).
 */
function promoteBaseUrl(working: string): void {
  try {
    const st = useBrainStore.getState()
    const current = normalizeBase(st.baseUrl)
    if (!working || working === current) return
    st.setBaseUrl(working)
    if (current) st.setAltBaseUrl(current)
    console.info('[Brain] base URL switched ->', working)
  } catch { /* ignore */ }
}

export function isBrainConfigured(): boolean {
  return baseUrls().length > 0
}

function headers(): Record<string, string> {
  const { token } = getConfig()
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) h['Authorization'] = `Bearer ${token}`
  return h
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

// ==================== Бэкофф по 429 ====================
// Мозг под нагрузкой отвечает 429 («волна занята»). Раньше это был обычный
// ретрай через 500/1500мс — три запроса подряд в тот же перегруженный сервер.
// Теперь 429 открывает общий шлюз: все запросы к мозгу ждут паузу
// (exponential + jitter, Retry-After учитывается), а не долбят сервер.
let gateUntil = 0
let consecutive429 = 0
const BACKOFF_BASE_MS = 4000
const BACKOFF_MAX_MS = 60_000

/** Сколько ещё действует пауза после 429 (мс). */
export function brainBackoffRemainingMs(): number {
  return Math.max(0, gateUntil - Date.now())
}

function retryAfterMs(res: Response): number | null {
  const raw = res.headers.get('retry-after')
  if (!raw) return null
  const seconds = Number(raw)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000
  const at = Date.parse(raw)
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : null
}

function noteBrain429(res: Response): void {
  consecutive429 += 1
  const base =
    retryAfterMs(res) ??
    Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (consecutive429 - 1))
  const jitter = Math.random() * base * 0.25
  gateUntil = Date.now() + Math.min(BACKOFF_MAX_MS, base + jitter)
}

function noteBrainSuccess(): void {
  // Не снимаем активный шлюз: успех одного лёгкого запроса не доказывает,
  // что волна освободилась. Счётчик сбрасываем только после паузы.
  if (Date.now() >= gateUntil) consecutive429 = 0
}

export interface BrainRequestOptions {
  /** Повторы при сетевой ошибке/5xx. 429 НЕ ретраится (см. бэкофф). */
  retries?: number
  /** Таймаут одного запроса, мс (по умолчанию 60с). */
  timeoutMs?: number
}

/** fetch с ретраями: 2 повтора, backoff 500/1500мс. 401/403/429 — без ретрая.
 *  Сетевая ошибка/таймаут/5xx → пробуем резервный URL (порт мобильного 3.7.84). */
export async function brainFetch<T>(
  path: string,
  init?: RequestInit,
  opts: BrainRequestOptions = {},
): Promise<T | null> {
  const list = baseUrls()
  if (list.length === 0) return null
  // Сервер недавно просил паузу — не создаём ему лишнюю нагрузку.
  if (brainBackoffRemainingMs() > 0) return null
  const retries = opts.retries ?? 2
  const timeoutMs = opts.timeoutMs ?? 60_000
  let lastErr: unknown = null
  for (let attempt = 0; attempt <= retries; attempt++) {
    for (const base of list) {
      const url = `${base}${path}`
      try {
        const res = await fetch(url, {
          ...init,
          headers: { ...headers(), ...(init?.headers as Record<string, string> ?? {}) },
          signal: AbortSignal.timeout(timeoutMs),
        })
        if (res.status === 401 || res.status === 403) {
          console.warn(`[Brain] auth failed ${res.status} for ${path}`)
          return null
        }
        if (res.status === 429) {
          noteBrain429(res)
          console.warn(
            `[Brain] 429 busy on ${path}, pause ${Math.round(brainBackoffRemainingMs())}ms`,
          )
          return null
        }
        if (!res.ok) {
          // 5xx может быть проблемой конкретного узла — пробуем резервный.
          lastErr = new Error(`HTTP ${res.status}`)
          if (res.status >= 500) continue
          return null
        }
        noteBrainSuccess()
        promoteBaseUrl(base)
        if (res.status === 204) return null
        return (await res.json()) as T
      } catch (e) {
        lastErr = e
        // сеть/таймаут/DNS — сразу к следующему URL в этом же проходе
      }
    }
    if (attempt < retries) await sleep(attempt === 0 ? 500 : 1500)
  }
  console.warn(`[Brain] request failed ${path}:`, lastErr)
  return null
}

export async function brainGet<T>(
  path: string,
  opts?: BrainRequestOptions,
): Promise<T | null> {
  return brainFetch<T>(path, { method: 'GET' }, opts)
}

export async function brainPost<T>(
  path: string,
  body: unknown,
  opts?: BrainRequestOptions,
): Promise<T | null> {
  return brainFetch<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) }, opts)
}

/** DELETE — для сброса серверного состояния (например, сида радио). */
export async function brainDelete<T>(path: string): Promise<T | null> {
  return brainFetch<T>(path, { method: 'DELETE' })
}

/** Сырой запрос с видимым HTTP-статусом (для диагностики publish). */
export async function brainRaw(
  path: string,
  init?: RequestInit,
): Promise<{ status: number; body: string } | null> {
  const { baseUrl } = getConfig()
  if (!baseUrl) return null
  if (brainBackoffRemainingMs() > 0) return null
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { ...headers(), ...((init?.headers as Record<string, string>) ?? {}) },
      signal: AbortSignal.timeout(15000),
    })
    if (res.status === 429) noteBrain429(res)
    else if (res.ok) noteBrainSuccess()
    const body = await res.text().catch(() => '')
    return { status: res.status, body: body.slice(0, 300) }
  } catch {
    return null
  }
}
