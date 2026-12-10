import { devtools, subscribeWithSelector } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { createWithEqualityFn } from 'zustand/traditional'
import { persist } from 'zustand/middleware'
import { SECURE_PREFIX, decryptSecret, encryptSecret } from '@/service/secure-persist'

/** Токен Яндекс-музыки в localStorage шифруем системным ключом. */
function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value))
}

async function encodeYandexPersisted(value: any): Promise<any> {
  const out = cloneJson(value)
  const token = out?.state?.settings?.yandexMusicToken
  if (typeof token === 'string' && token && !token.startsWith(SECURE_PREFIX)) {
    const enc = await encryptSecret(token)
    if (enc) out.state.settings.yandexMusicToken = enc
  }
  return out
}

async function decodeYandexPersisted(value: any): Promise<any> {
  const out = cloneJson(value)
  const token = out?.state?.settings?.yandexMusicToken
  if (typeof token === 'string' && token.startsWith(SECURE_PREFIX)) {
    const plain = await decryptSecret(token)
    out.state.settings.yandexMusicToken = plain ?? ''
  }
  return out
}

export interface YandexMusicSettings {
  yandexMusicEnabled: boolean
  yandexMusicToken: string // x_token от Яндекс
  yandexMusicLogin: string // Логин для отображения
}

interface YandexMusicStore {
  settings: YandexMusicSettings

  // Actions
  setYandexMusicEnabled: (enabled: boolean) => void
  setYandexMusicToken: (token: string) => void
  setYandexMusicLogin: (login: string) => void
  clearCredentials: () => void
}

const defaultSettings: YandexMusicSettings = {
  yandexMusicEnabled: false,
  yandexMusicToken: '',
  yandexMusicLogin: '',
}

export const useYandexMusicStore = createWithEqualityFn<YandexMusicStore>()(
  persist(
    subscribeWithSelector(
      devtools(
        immer((set) => ({
          settings: defaultSettings,

          setYandexMusicEnabled: (enabled: boolean) => {
            set((state) => {
              state.settings.yandexMusicEnabled = enabled
            })
          },

          setYandexMusicToken: (token: string) => {
            set((state) => {
              state.settings.yandexMusicToken = token.trim()
              if (token.trim()) {
                state.settings.yandexMusicEnabled = true
              }
            })
          },

          setYandexMusicLogin: (login: string) => {
            set((state) => {
              state.settings.yandexMusicLogin = login.trim()
            })
          },

          clearCredentials: () => {
            set((state) => {
              state.settings.yandexMusicToken = ''
              state.settings.yandexMusicLogin = ''
              state.settings.yandexMusicEnabled = false
            })
          },
        })),
        {
          name: 'yandex_music_store',
        },
      ),
    ),
    {
      name: 'yandex-music-settings',
      storage: {
        getItem: async (name) => {
          const item = localStorage.getItem(name)
          if (!item) return null
          const parsed = JSON.parse(item)
          const inMemory = await decodeYandexPersisted(parsed)
          try {
            const forDisk = await encodeYandexPersisted(parsed)
            const encoded = JSON.stringify(forDisk)
            if (encoded !== item) localStorage.setItem(name, encoded)
          } catch {
            // оставим как есть
          }
          return inMemory
        },
        setItem: async (name, value) => {
          const forDisk = await encodeYandexPersisted(value)
          localStorage.setItem(name, JSON.stringify(forDisk))
        },
        removeItem: async (name) => {
          localStorage.removeItem(name)
        },
      },
    },
  ),
)

export const useYandexMusic = () => useYandexMusicStore((state) => state)
