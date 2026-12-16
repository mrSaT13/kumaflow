import { devtools, subscribeWithSelector } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { createWithEqualityFn } from 'zustand/traditional'
import { persist } from 'zustand/middleware'

export interface AudiobookshelfConfig {
  enabled: boolean
  url: string
  apiKey: string
  isConnected: boolean
  lastSync?: string
}

interface AudiobookshelfStore {
  config: AudiobookshelfConfig
  /** Интеграция Audiobookshelf включена на KumaFlow Brain (режим «через мозг»). */
  brainAvailable: boolean
  lastBrainProbe: number

  // Actions
  setEnabled: (enabled: boolean) => void
  setUrl: (url: string) => void
  setApiKey: (apiKey: string) => void
  setConnected: (connected: boolean) => void
  setLastSync: (date: string) => void
  resetConfig: () => void
  setBrainAvailable: (available: boolean) => void
  /** Проверить /api/audiobooks/home у мозга (не чаще раза в 30с без force). */
  refreshBrainAvailability: (force?: boolean) => Promise<void>

  // Test connection
  testConnection: () => Promise<boolean>
}

const defaultConfig: AudiobookshelfConfig = {
  enabled: false,
  url: '',
  apiKey: '',
  isConnected: false,
}

export const useAudiobookshelfStore = createWithEqualityFn<AudiobookshelfStore>()(
  persist(
    subscribeWithSelector(
      devtools(
        immer((set, get) => ({
          config: defaultConfig,
          brainAvailable: false,
          lastBrainProbe: 0,

          setBrainAvailable: (available: boolean) => {
            set((state) => {
              state.brainAvailable = available
            })
          },

          refreshBrainAvailability: async (force = false) => {
            const now = Date.now()
            const st = get()
            if (!force && now - (st.lastBrainProbe || 0) < 30000) return
            set((state) => {
              state.lastBrainProbe = now
            })
            try {
              const [{ brainGet }, { isBrainActive }] = await Promise.all([
                import('@/service/brain-client'),
                import('@/store/brain.store'),
              ])
              if (!isBrainActive()) {
                get().setBrainAvailable(false)
                return
              }
              // brainGet вернёт null при сети/ошибке/бэкоффе — не мигаем
              const res = await brainGet<{ available?: boolean }>(
                '/api/audiobooks/home?limit=1',
              )
              if (res) get().setBrainAvailable(res.available === true)
            } catch {
              /* оставляем прежнее состояние */
            }
          },

          setEnabled: (enabled: boolean) => {
            set((state) => {
              state.config.enabled = enabled
            })
          },

          setUrl: (url: string) => {
            set((state) => {
              state.config.url = url.trim()
            })
          },

          setApiKey: (apiKey: string) => {
            set((state) => {
              state.config.apiKey = apiKey.trim()
            })
          },

          setConnected: (connected: boolean) => {
            set((state) => {
              state.config.isConnected = connected
            })
          },

          setLastSync: (date: string) => {
            set((state) => {
              state.config.lastSync = date
            })
          },

          resetConfig: () => {
            set({
              config: defaultConfig,
            })
          },

          testConnection: async () => {
            const { config } = get()

            if (!config.url || !config.apiKey) {
              return false
            }

            try {
              const baseUrl = config.url.replace(/\/$/, '')
              const url = `${baseUrl}/api/libraries`

              // В Electron используем IPC через window.api
              const win = window as any
              if (win.api && win.api.audiobookshelfRequest) {
                await win.api.audiobookshelfRequest(url, 'GET', undefined, config.apiKey)
                set((state) => {
                  state.config.isConnected = true
                })
                return true
              }

              // В веб-версии или если IPC недоступен - прямой запрос
              const response = await fetch(url, {
                headers: {
                  'Authorization': `Bearer ${config.apiKey}`,
                },
              })

              const isConnected = response.status === 200
              set((state) => {
                state.config.isConnected = isConnected
              })

              return isConnected
            } catch (error) {
              console.error('[Audiobookshelf] Connection test failed:', error)
              set((state) => {
                state.config.isConnected = false
              })
              return false
            }
          },
        })),
        {
          name: 'audiobookshelf_store',
        },
      ),
    ),
    {
      name: 'audiobookshelf-persistence',
      storage: {
        getItem: async (name) => {
          const item = localStorage.getItem(name)
          return item ? JSON.parse(item) : null
        },
        setItem: async (name, value) => {
          localStorage.setItem(name, JSON.stringify(value))
        },
        removeItem: async (name) => {
          localStorage.removeItem(name)
        },
      },
    },
  ),
)

export const useAudiobookshelf = () => useAudiobookshelfStore((state) => state)
