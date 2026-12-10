/**
 * Шифрование секретов в localStorage системным ключом Electron.
 *
 * safeStorage живёт в main-процессе (DPAPI на Windows, Keychain на macOS),
 * renderer ходит туда через preload (window.api.secureStore). Если API нет
 * (web/dev), функции возвращают null/false — вызывающий код оставляет
 * прежнее поведение, чтобы ничего не сломать.
 */

export const SECURE_PREFIX = 'enc:v1:'

function secureStore(): any | null {
  if (typeof window === 'undefined') return null
  const api = (window as any).api
  return api?.secureStore ?? null
}

export async function encryptSecret(plain: string): Promise<string | null> {
  const sec = secureStore()
  if (!sec?.encrypt || !plain) return null
  try {
    const res = await sec.encrypt(plain)
    if (res?.ok && typeof res.value === 'string') {
      return `${SECURE_PREFIX}${res.value}`
    }
  } catch {
    // fallback — оставляем как есть
  }
  return null
}

export async function decryptSecret(value: string): Promise<string | null> {
  if (!value?.startsWith(SECURE_PREFIX)) return null
  const sec = secureStore()
  if (!sec?.decrypt) return null
  try {
    const res = await sec.decrypt(value.slice(SECURE_PREFIX.length))
    if (res?.ok && typeof res.value === 'string') return res.value
  } catch {
    // ключ сменился/недоступен — считаем, что секрета нет
  }
  return null
}

/** Читает значение из localStorage, мигрируя старый plaintext в шифр. */
export async function secureStorageGet(key: string): Promise<string | null> {
  const raw = localStorage.getItem(key)
  if (!raw) return null
  if (!raw.startsWith(SECURE_PREFIX)) {
    const enc = await encryptSecret(raw)
    if (enc) localStorage.setItem(key, enc)
    return raw
  }
  return decryptSecret(raw)
}

export async function secureStorageSet(key: string, value: string): Promise<void> {
  if (!value) {
    localStorage.removeItem(key)
    return
  }
  const enc = await encryptSecret(value)
  localStorage.setItem(key, enc ?? value)
}

export function secureStorageRemove(key: string): void {
  localStorage.removeItem(key)
}
