import { electronApp, optimizer, platform } from '@electron-toolkit/utils'
import { app, ipcMain, protocol, safeStorage } from 'electron'
import { createAppMenu } from './core/menu'
import { initAutoUpdater } from './core/updater'
import { createWindow, mainWindow, sendToRenderer } from './window'
import { initAudiobookshelfIPC } from './core/audiobookshelf'
import { setupLocalMusicHandlers } from './core/local-music-handler'
import { startRemoteServer, stopRemoteServer, updateRemoteState, setRemoteMainWindow, getRemoteStatus, setRemotePort, setRemoteHost, getRemotePin, setRemotePin, setRemoteBaseAppUrl, setupRemoteQueueHandler, getConnectedClients, saveRemoteSettings } from '../../src/service/remote-server'
// 🆕 DLNA - dynamic import чтобы не тянуть localStorage в main process
// 🆕 DLNA - lazy getter чтобы не тянуть localStorage при старте
let _dlnaService: any = null
async function getDlnaService() {
  if (!_dlnaService) {
    const { dlnaService } = await import('../../src/service/dlna-service')
    _dlnaService = dlnaService
  }
  return _dlnaService
}
import { spawn } from 'child_process'
import { join } from 'path'
import * as fs from 'fs'

/* // TODO: Jellyfin/MusicAssistant integration
ipcMain.handle('server:detect-type', async (_event, url: string) => {
...
*/

export let isQuitting = false

// Храним выбранный IP для Remote Control
let selectedRemoteIp: string | null = null

// Helper: получить первый доступный локальный IP
function getFirstLocalIp(): string | null {
  try {
    const os = require('os')
    const interfaces = os.networkInterfaces()
    for (const name of Object.keys(interfaces)) {
      const iface = interfaces[name]
      if (!iface) continue
      for (const ip of iface) {
        if (ip.family === 'IPv4' && !ip.internal) {
          return ip.address
        }
      }
    }
  } catch (error) {
    console.error('[Main] Error getting local IP:', error)
  }
  return null
}

// Логирование в файл для production (безопасное: stdout в упакованном exe может быть закрыт -> EPIPE)
const logPath = join(app.getPath('userData'), 'kumaflow-debug.log')
// Ротация: чтобы лог не разрастался до 70МБ и не забивал диск
try {
  const stat = fs.statSync(logPath)
  if (stat.size > 10 * 1024 * 1024) {
    fs.writeFileSync(logPath, `[truncated at ${new Date().toISOString()}, was ${(stat.size / 1024 / 1024).toFixed(1)}MB]\n`)
  }
} catch { /* файла ещё нет — ок */ }
export function logToFile(message: string) {
  try {
    const timestamp = new Date().toISOString()
    const logMessage = `[${timestamp}] ${message}\n`
    fs.appendFile(logPath, logMessage, () => {})
  } catch { /* никогда не роняем main из-за лога */ }
}

// Перехватываем console.* для логирования — stdout глушим безопасно (EPIPE в exe без консоли)
const originalConsoleLog = console.log.bind(console)
const originalConsoleError = console.error.bind(console)
const originalConsoleWarn = console.warn.bind(console)
function safeConsole(original: (...a: unknown[]) => void) {
  return (...args: unknown[]) => {
    try {
      logToFile(args.map((a) => String(a)).join(' '))
    } catch { /* ignore */ }
    try {
      original(...args)
    } catch { /* EPIPE: stdout закрыт — игнорируем */ }
  }
}
console.log = safeConsole(originalConsoleLog) as typeof console.log
console.error = safeConsole(originalConsoleError) as typeof console.error
console.warn = safeConsole(originalConsoleWarn) as typeof console.warn
// Страховка от EPIPE на уровне потоков и как uncaughtException
try {
  process.stdout?.on('error', () => {})
  process.stderr?.on('error', () => {})
} catch { /* ignore */ }
process.on('uncaughtException', (err) => {
  if ((err as NodeJS.ErrnoException)?.code === 'EPIPE') return
  try {
    logToFile(`uncaughtException: ${err?.stack || err}`)
  } catch { /* ignore */ }
  throw err
})

const currentDesktop = process.env.XDG_CURRENT_DESKTOP ?? ''

if (platform.isLinux && currentDesktop.toLowerCase().includes('gnome')) {
  process.env.XDG_CURRENT_DESKTOP = 'Unity'
}

const instanceLock = app.requestSingleInstanceLock()

if (!instanceLock) {
  app.quit()
} else {
  // Отключаем CORS для Electron (только для разработки!)
  app.commandLine.appendSwitch('disable-features', 'OutOfBlinkCors')
  app.commandLine.appendSwitch('disable-web-security')
  
  createAppMenu()

  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return

    if (mainWindow.isMinimized()) {
      mainWindow.restore()
    } else if (!mainWindow.isVisible()) {
      mainWindow.show()
    }

    mainWindow.focus()
  })

  app.whenReady().then(() => {
    electronApp.setAppUserModelId('com.kumaflow.app')
    
    // Сначала создаём окно
    createWindow()
    
    // Устанавливаем главное окно для remote
    setRemoteMainWindow(mainWindow)

    // Настраиваем обработчик очереди для remote
    setupRemoteQueueHandler()

    // Инициализация Remote Control
    console.log('[Main] Initializing Remote Control...')
    
    // Регистрируем протокол для локальных файлов
    // Это позволяет загружать локальные аудиофайлы с кириллицей в пути
    protocol.registerFileProtocol('kumaflow-local', (request, callback) => {
      // Извлекаем путь из URL
      const url = request.url.replace('kumaflow-local://', '')
      const filePath = decodeURIComponent(url)
      
      console.log('[Protocol] kumaflow-local request:', filePath)
      
      // Проверяем существование файла
      import('fs').then(({ promises: fs }) => {
        fs.access(filePath).then(() => {
          callback({ path: filePath })
        }).catch((err) => {
          console.error('[Protocol] File access error:', err.message)
          callback({ error: -6 }) // ERR_FILE_NOT_FOUND
        })
      })
    })

    initAutoUpdater()
    initAudiobookshelfIPC()
    setupLocalMusicHandlers()
    
    // Remote Control IPC handlers
    ipcMain.handle('remote-control:start', async (event, portOrOpts?: number | { port?: number; host?: string }) => {
      const port = typeof portOrOpts === 'number' ? portOrOpts : portOrOpts?.port
      const host = typeof portOrOpts === 'object' ? portOrOpts?.host : undefined
      if (port) {
        setRemotePort(port)
      }
      if (host) {
        setRemoteHost(host)
      }
      // host для listen: выбранный IP или 0.0.0.0 (все интерфейсы, включая VPN).
      // Слушаем на 0.0.0.0 всегда, чтобы VPN-адрес тоже работал.
      const { loadRemoteControlSettings } = await import('../../src/service/remote-server')
      const saved = await loadRemoteControlSettings().catch(() => ({} as any))
      if (saved?.ip && !selectedRemoteIp) selectedRemoteIp = saved.ip
      await startRemoteServer({ enabled: true, port: port || saved?.port || 4333, host: '0.0.0.0' })
      // Запоминаем, что сервер включён — иначе после перезапуска main не знает,
      // что нужно автозапускаться (раньше enabled вообще нигде не сохранялся).
      await saveRemoteSettings({ enabled: true, port: port || saved?.port || 4333 })
      return getRemoteStatus()
    })

    ipcMain.handle('remote-control:stop', async () => {
      await stopRemoteServer()
      await saveRemoteSettings({ enabled: false })
      return getRemoteStatus()
    })

    ipcMain.handle('remote-control:get-status', () => {
      return getRemoteStatus()
    })

    ipcMain.handle('remote-control:get-url', async () => {
      const status = getRemoteStatus()
      const ip = selectedRemoteIp || getFirstLocalIp() || 'localhost'
      const pin = await getRemotePin().catch(() => null)
      const pinPart = pin ? `?pin=${encodeURIComponent(pin)}` : ''
      return `http://${ip}:${status.port}${pinPart}`
    })

    ipcMain.handle('remote-control:get-all-ips', () => {
      const os = require('os')
      const interfaces = os.networkInterfaces()
      const ips: { ip: string; iface: string; internal: boolean }[] = []
      for (const name of Object.keys(interfaces)) {
        const iface = interfaces[name]
        if (!iface) continue
        for (const ip of iface) {
          if (ip.family === 'IPv4') {
            ips.push({ ip: ip.address, iface: name, internal: !!ip.internal })
          }
        }
      }
      const vpnRe = /tailscale|wg|wireguard|tun|tap|vpn|zerotier/i
      ips.sort((a, b) => {
        const rank = (x: { internal: boolean; iface: string }) =>
          x.internal ? 2 : vpnRe.test(x.iface) ? 1 : 0
        return rank(a) - rank(b)
      })
      return ips
    })

    ipcMain.handle('remote-control:get-all-urls', async () => {
      const status = getRemoteStatus()
      const pin = await getRemotePin().catch(() => null)
      const pinPart = pin ? `?pin=${encodeURIComponent(pin)}` : ''
      const os = require('os')
      const interfaces = os.networkInterfaces()
      const urls: { ip: string; iface: string; url: string }[] = []
      const seen = new Set<string>()
      for (const name of Object.keys(interfaces || {})) {
        const iface = (interfaces as any)[name]
        if (!iface) continue
        for (const ip of iface) {
          if (ip.family === 'IPv4' && !seen.has(ip.address)) {
            seen.add(ip.address)
            urls.push({ ip: ip.address, iface: name, url: `http://${ip.address}:${status.port}${pinPart}` })
          }
        }
      }
      return urls
    })

    ipcMain.handle('remote-control:set-ip', async (event, ip: string) => {
      const clean = (ip || '').trim()
      if (clean === '0.0.0.0') {
        selectedRemoteIp = null
      } else {
        selectedRemoteIp = clean
      }
      console.log(`[Remote] IP set to: ${clean} (listen 0.0.0.0)`)
      // Сохраняем выбор, чтобы после перезапуска показывался тот же адрес (VPN и т.п.)
      setRemoteHost(clean || '0.0.0.0')
      return true
    })

    ipcMain.handle('remote-control:set-pin', async (event, pin: string) => {
      const ok = await setRemotePin(pin)
      return ok
    })

    ipcMain.handle('remote-control:has-pin', async () => {
      const pin = await getRemotePin()
      return !!pin
    })

    ipcMain.handle('remote-control:get-port', () => {
      return getRemoteStatus().port
    })

    ipcMain.handle('remote-control:set-port', (event, port: number) => {
      return setRemotePort(port)
    })

    // Установка Subsonic сервера для remote проксирования
    ipcMain.handle('remote-control:set-subsonic-url', async (event, url: string, username: string, password: string, authType: 'token' | 'password') => {
      await setRemoteBaseAppUrl(url, username, password, authType)
      return true
    })

    // Проверка есть ли сохранённые учётные данные
    ipcMain.handle('remote-control:hasSavedCredentials', async () => {
      const { loadRemoteControlSettings, loadSubsonicCredentials } = await import('../../src/service/remote-server')
      const creds = await loadSubsonicCredentials()
      return creds !== null
    })

    // Загрузить сохранённые настройки remote control
    ipcMain.handle('remote-control:loadSettings', async () => {
      const { loadRemoteControlSettings } = await import('../../src/service/remote-server')
      const s = await loadRemoteControlSettings()
      if (s?.ip) selectedRemoteIp = s.ip
      return s
    })

    // Восстанавливаем выбранный IP при старте (чтобы VPN-адрес не сбрасывался на первый)
    // и автозапускаем сервер, если он был включён. Раньше автозапуска в main не было
    // вовсе — сервер поднимался только тихим рестартом при открытии настроек
    // (RemoteControlSettings.loadStatus), отсюда и баг «после перезапуска remote
    // оживает только когда открою настройки».
    import('../../src/service/remote-server').then(async ({ loadRemoteControlSettings }) => {
      try {
        const s = await loadRemoteControlSettings()
        if (s?.ip) {
          selectedRemoteIp = s.ip
          console.log(`[Remote] Restored saved IP: ${s.ip}`)
        }
        if (s?.enabled) {
          console.log('[Remote] Autostarting server (was enabled before restart)...')
          try {
            await startRemoteServer({ enabled: true, port: s.port || 4333, host: '0.0.0.0' })
            console.log('[Remote] Autostart OK, listening')
          } catch (e1) {
            // Частый кейс: старый процесс ещё держит порт (дев-рестарт).
            // Один ретрай через 5с вместо молчаливого warn — иначе пульт
            // молчит до первого открытия настроек.
            console.warn('[Remote] Autostart attempt 1 failed, retry in 5s:', (e1 as Error)?.message)
            await new Promise((r) => setTimeout(r, 5000))
            await startRemoteServer({ enabled: true, port: s.port || 4333, host: '0.0.0.0' })
            console.log('[Remote] Autostart OK on retry, listening')
          }
        }
      } catch (e) {
        // Не роняем старт приложения: порт может быть занят, сервер поднимется
        // тихим рестартом при открытии настроек и корневым автостартом в App.
        console.warn('[Remote] Autostart failed:', (e as Error)?.message)
      }
    })

    // Получить список подключённых клиентов
    ipcMain.handle('remote-control:get-connected-clients', () => {
      return getConnectedClients()
    })
    
    // DLNA IPC handlers
    ipcMain.handle('dlna:start', async (event, port?: number) => {
      console.log('[DLNA IPC] Start requested, port:', port || 8080)
      const dlnaService = await getDlnaService()
      const result = await dlnaService.start(port || 8080)
      console.log('[DLNA IPC] Start result:', result)
      return result
    })
    
    ipcMain.handle('dlna:stop', async () => {
      console.log('[DLNA IPC] Stop requested')
      const dlnaService = await getDlnaService()
      await dlnaService.stopServer()
      return true
    })
    
    ipcMain.handle('dlna:scan', async () => {
      console.log('[DLNA IPC] Scan requested')
      const dlnaService = await getDlnaService()
      const devices = await dlnaService.scanDevices(3000)
      console.log('[DLNA IPC] Scan result:', devices.length, 'devices')
      return devices
    })
    
    ipcMain.handle('dlna:cast', async (event, device: any, trackId: string) => {
      console.log('[DLNA IPC] Cast requested:', device.name, trackId)
      
      try {
        // Получаем информацию о треке из Subsonic
        const { subsonic } = await import('../../src/service/subsonic')
        const song = await subsonic.songs.getSong(trackId)
        
        if (!song) {
          console.error('[DLNA IPC] Track not found:', trackId)
          return false
        }
        
        // Формируем TrackInfo
        const trackInfo = {
          id: song.id,
          title: song.title || 'Unknown',
          artist: song.artist || 'Unknown',
          album: song.album,
          duration: song.duration,
          // Формируем полный URL обложки
          coverUrl: song.coverArt 
            ? `${subsonic.baseUrl}/rest/getCoverArt?id=${song.coverArt}&f=json`
            : undefined,
          streamUrl: `${subsonic.baseUrl}/rest/stream?id=${trackId}&f=json`,
        }
        
        console.log('[DLNA IPC] Track info:', trackInfo.title, 'by', trackInfo.artist)
        
        const dlnaService = await getDlnaService()
        const result = await dlnaService.castToDevice(device, trackInfo)
        console.log('[DLNA IPC] Cast result:', result)
        return result
      } catch (error) {
        console.error('[DLNA IPC] Cast error:', error)
        return false
      }
    })

    ipcMain.handle('dlna:getCurrentDevice', async () => {
      const dlnaService = await getDlnaService()
      const device = dlnaService.getCurrentDevice()
      return device
    })

    // Обработчик состояния плеера для remote clients
    ipcMain.on('player-state-update', (event, state) => {
      console.log('[Remote] ✅ Получено состояние от плеера:', {
        title: state?.title,
        artist: state?.artist,
        isPlaying: state?.isPlaying,
        duration: state?.duration,
        progress: state?.progress,
      })
      updateRemoteState(state)
    })

    // Yandex Music Auth IPC
    ipcMain.handle('yandex-music:auth', async (_, { login, password }) => {
      console.log('[YandexAuth] Starting auth for:', login)
      
      return new Promise((resolve) => {
        const scriptPath = join(app.getAppPath(), 'electron/main/yandex-auth.py')
        console.log('[YandexAuth] Script path:', scriptPath)
        
        // Пароль передаём через stdin, а не аргументом командной строки:
        // argv виден в списке процессов/логах системы.
        const python = spawn('python3', [scriptPath], {
          stdio: ['pipe', 'pipe', 'pipe'],
        })
        try {
          python.stdin.write(JSON.stringify({ login, password }))
          python.stdin.end()
        } catch (err) {
          console.error('[YandexAuth] stdin write failed:', err)
        }
        
        let output = ''
        let error = ''
        
        python.stdout.on('data', (data) => {
          console.log('[YandexAuth] stdout:', data.toString())
          output += data.toString()
        })
        
        python.stderr.on('data', (data) => {
          console.error('[YandexAuth] stderr:', data.toString())
          error += data.toString()
        })
        
        python.on('close', (code) => {
          console.log('[YandexAuth] Process closed with code:', code)
          if (code === 0) {
            try {
              const result = JSON.parse(output)
              resolve(result)
            } catch (e) {
              console.error('[YandexAuth] Parse error:', e)
              resolve({ error: 'Failed to parse response' })
            }
          } else {
            resolve({ error: error || 'Authentication failed' })
          }
        })
        
        python.on('error', (err) => {
          console.error('[YandexAuth] Spawn error:', err)
          resolve({ error: err.message })
        })
      })
    })
    
    // Yandex Music API IPC (через Node.js для обхода CORS)
    ipcMain.handle('yandex-music:api', async (_, { endpoint, token, params }) => {
      console.log('[YandexAPI] Request:', endpoint, params)

      return new Promise((resolve) => {
        const https = require('https')

        const url = new URL(`https://api.music.yandex.net${endpoint}`)
        Object.entries(params || {}).forEach(([key, value]) => {
          url.searchParams.set(key, value)
        })

        console.log('[YandexAPI] Full URL:', url.toString())

        const options = {
          method: 'GET',
          headers: {
            'Authorization': `OAuth ${token}`,
          },
        }

        const req = https.request(url, options, (res) => {
          let data = ''

          res.on('data', (chunk) => {
            data += chunk
          })

          res.on('end', () => {
            try {
              resolve(JSON.parse(data))
            } catch (e) {
              resolve({ error: 'Failed to parse response' })
            }
          })
        })

        req.on('error', (err) => {
          console.error('[YandexAPI] Request error:', err)
          resolve({ error: err.message })
        })

        req.end()
      })
    })

    // Dev-логин без ввода пароля: в установленном плеере креды Subsonic уже
    // лежат в remote-control-config.json (AES). В дев-сборке origin другой
    // (localhost вместо file://), поэтому localStorage пустой — поднимаем
    // сессию из этого файла. В прод-сборке канал не регистрируется.
    if (!app.isPackaged) {
      ipcMain.handle('dev:seed-credentials', async () => {
        try {
          const { loadSubsonicCredentials } = await import(
            '../../src/service/remote-server'
          )
          return (await loadSubsonicCredentials()) ?? null
        } catch {
          return null
        }
      })
    }

    // Шифрование секретов в localStorage системным ключом (DPAPI/Keychain).
    // Renderer сам решает, что шифровать; ключ наружу не отдаём.
    ipcMain.handle('secure-store:available', () => {
      try {
        return safeStorage.isEncryptionAvailable()
      } catch {
        return false
      }
    })

    ipcMain.handle('secure-store:encrypt', (_, plain: string) => {
      try {
        if (!plain || !safeStorage.isEncryptionAvailable()) return { ok: false }
        return {
          ok: true,
          value: safeStorage.encryptString(String(plain)).toString('base64'),
        }
      } catch (err) {
        console.error('[SecureStore] encrypt failed:', err)
        return { ok: false }
      }
    })

    ipcMain.handle('secure-store:decrypt', (_, payload: string) => {
      try {
        if (!payload) return { ok: false }
        return {
          ok: true,
          value: safeStorage.decryptString(Buffer.from(String(payload), 'base64')),
        }
      } catch (err) {
        console.error('[SecureStore] decrypt failed:', err)
        return { ok: false }
      }
    })

    // External fetch proxy (for CORS)
    ipcMain.handle('fetch-external', async (_, { url }) => {
      let parsed: URL
      try {
        parsed = new URL(String(url))
      } catch {
        throw new Error('fetch-external: invalid URL')
      }
      // Только http(s): file:, data:, ftp: и кастомные схемы не должны
      // попадать в main-процесс даже при XSS в рендерере.
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`fetch-external: protocol not allowed (${parsed.protocol})`)
      }
      console.log('[ExternalFetch] Fetching:', parsed.toString())

      return new Promise((resolve, reject) => {
        const https = require('https')
        const http = require('http')

        const lib = parsed.protocol === 'https:' ? https : http

        const req = lib.get(parsed.toString(), {
          headers: {
            'Accept-Encoding': 'gzip, deflate',
          },
        }, (res: any) => {
          let data = ''

          // Обработка gzip
          if (res.headers['content-encoding'] === 'gzip') {
            const zlib = require('zlib')
            const chunks: Buffer[] = []

            res.on('data', (chunk: Buffer) => {
              chunks.push(chunk)
            })

            res.on('end', () => {
              const buffer = Buffer.concat(chunks)
              zlib.gunzip(buffer, (err: Error, decompressed: Buffer) => {
                if (err) {
                  console.error('[ExternalFetch] Gzip decompress error:', err)
                  reject(err)
                  return
                }

                const text = decompressed.toString('utf8')
                console.log('[ExternalFetch] Decompressed response:', text.substring(0, 200))

                try {
                  const json = JSON.parse(text)
                  resolve(json)
                } catch (e) {
                  console.warn('[ExternalFetch] Not JSON, returning raw text')
                  resolve({ _raw: text, _isRaw: true })
                }
              })
            })
          } else {
            // Обычный ответ без сжатия
            res.on('data', (chunk: string) => {
              data += chunk
            })

            res.on('end', () => {
              console.log('[ExternalFetch] Raw response:', data.substring(0, 200))

              try {
                const json = JSON.parse(data)
                resolve(json)
              } catch (e) {
                console.warn('[ExternalFetch] Not JSON, returning raw text')
                resolve({ _raw: data, _isRaw: true })
              }
            })
          }
        })

        req.on('error', (err) => {
          console.error('[ExternalFetch] Request error:', err)
          reject(err)
        })

        req.end()
      })
    })

    // Last.fm Scrobble IPC (для обхода CORS)
    ipcMain.handle('lastfm-scrobble', async (_, { url, method, body }) => {
      let parsed: URL
      try {
        parsed = new URL(String(url))
      } catch {
        throw new Error('lastfm-scrobble: invalid URL')
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`lastfm-scrobble: protocol not allowed (${parsed.protocol})`)
      }
      console.log('[Last.fm IPC] Scrobbling:', parsed.toString().substring(0, 80) + '...')
      console.log('[Last.fm IPC] Body:', body?.substring(0, 150) + '...')

      return new Promise((resolve, reject) => {
        const https = require('https')
        const http = require('http')

        const lib = parsed.protocol === 'https:' ? https : http

        // Last.fm требует POST с body
        const options = {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(body || ''),
          },
        }

        const req = lib.request(parsed.toString(), options, (res: any) => {
          let data = ''

          res.on('data', (chunk: string) => {
            data += chunk
          })

          res.on('end', () => {
            console.log('[Last.fm IPC] Raw response:', data.substring(0, 300))
            
            // Last.fm возвращает XML, парсим его
            try {
              // Проверяем статус в XML
              const statusMatch = data.match(/<lfm status="([^"]+)"/)
              if (statusMatch) {
                const status = statusMatch[1]
                console.log('[Last.fm IPC] LFM status:', status)
                
                if (status === 'ok') {
                  // Успех!
                  resolve({ status: 'ok', raw: data })
                } else {
                  // Ошибка Last.fm
                  const errorMatch = data.match(/<error code="(\d+)">([^<]+)<\/error>/)
                  const errorCode = errorMatch ? errorMatch[1] : 'unknown'
                  const errorMessage = errorMatch ? errorMatch[2] : 'Unknown error'
                  console.error('[Last.fm IPC] LFM error:', errorCode, errorMessage)
                  resolve({ error: 'Last.fm error', code: errorCode, message: errorMessage, raw: data })
                }
              } else {
                // Не XML ответ
                console.error('[Last.fm IPC] Unknown response format:', data.substring(0, 100))
                resolve({ error: 'Unknown response format', raw: data })
              }
            } catch (e) {
              console.error('[Last.fm IPC] Parse error:', e, data)
              resolve({ error: 'Parse error', message: e.message, raw: data })
            }
          })
        })

        req.on('error', (err: any) => {
          console.error('[Last.fm IPC] Request error:', err)
          reject(err)
        })

        // ОТПРАВЛЯЕМ BODY!
        if (body) {
          req.write(body)
        }

        req.end()
      })
    })
  })

  app.on('activate', function () {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow()
      return
    }

    if (mainWindow.isMinimized()) {
      mainWindow.restore()
    } else if (!mainWindow.isVisible()) {
      mainWindow.show()
    }

    mainWindow.focus()
  })

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)

    window.webContents.on('before-input-event', (event, input) => {
      if (input.key === 'F11') {
        event.preventDefault()
      }
      
      // Ctrl+Shift+I для открытия DevTools в production
      if (input.control && input.shift && input.key === 'I') {
        window.webContents.openDevTools()
      }
    })
  })

  // Единый before-quit поток (сейв → стоп пульта → выход).
  // Обнова ставится сама через autoInstallOnAppQuit в updater.ts —
  // отдельных хендлеров здесь и там больше нет, иначе они гоняются
  // друг с другом и выход может зациклиться.
  let isQuitFlowRunning = false

  app.on('before-quit', async (e) => {
    // Повторный вход (из app.quit() ниже) — выходим сразу
    if (isQuitting || isQuitFlowRunning) {
      return
    }

    e.preventDefault()
    isQuitFlowRunning = true
    console.log('[App] before-quit triggered — saving all data...')
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        await mainWindow.webContents.executeJavaScript(`
          (async () => {
            try {
              const stores = ['ml_profile', 'ratings', 'settings', 'accounts-persistence', 
                             'homepage-settings', 'page-design-settings', 'theme-store',
                             'ml-playlists', 'ml-playlists-state', 'generated-playlists',
                             'app-persistence', 'auth-persistence', 'shared-accounts'];
              
              for (const key of stores) {
                const data = localStorage.getItem(key);
                if (data) {
                  console.log('[Save] ✓', key, '(' + data.length + ' bytes)');
                } else {
                  console.log('[Save] -', key, '(empty)');
                }
              }
              
              // Форсируем запись localStorage
              window.dispatchEvent(new Event('beforeunload'));
              await new Promise(r => setTimeout(r, 500));
            } catch (e) {
              console.error('[Save] Error:', e);
            }
          })();
        `)
        console.log('[App] Data save complete')
      } catch (err) {
        console.error('[App] Error saving data:', err)
      }
    }

    // Остановка remote сервера (раньше был отдельным хендлером)
    try {
      console.log('[Remote] Shutting down remote server on app quit...')
      await stopRemoteServer()
    } catch (err) {
      console.error('[Remote] Stop error (continuing quit):', err)
    }

    isQuitting = true
    app.quit()
  })

  app.on('window-all-closed', () => {
    if (!platform.isMacOS) {
      app.quit()
    }
  })
}
