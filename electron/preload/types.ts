import {
  type ProgressInfo,
  type UpdateCheckResult,
  type UpdateDownloadedEvent,
  type UpdateInfo,
} from 'electron-updater'
import { RpcPayload } from '../main/core/discordRpc'
import { IDownloadPayload } from '../main/core/downloads'
import { ISettingPayload } from '../main/core/settings'

export enum IpcChannels {
  FullscreenStatus = 'fullscreen-status',
  ToggleFullscreen = 'toggle-fullscreen',
  IsFullScreen = 'is-fullscreen',
  IsMaximized = 'is-maximized',
  MaximizedStatus = 'maximized-status',
  ToggleMaximize = 'toggle-maximize',
  ToggleMinimize = 'toggle-minimize',
  CloseWindow = 'close-window',
  ThemeChanged = 'theme-changed',
  UpdateNativeTheme = 'update-native-theme',
  HandleDownloads = 'handle-downloads',
  DownloadCompleted = 'download-completed',
  DownloadFailed = 'download-failed',
  UpdatePlayerState = 'update-player-state',
  PlayerStateListener = 'player-state-listener',
  SetDiscordRpcActivity = 'set-discord-rpc-activity',
  ClearDiscordRpcActivity = 'clear-discord-rpc-activity',
  SaveAppSettings = 'save-app-settings',
  CheckForUpdates = 'check-for-updates',
  DownloadUpdate = 'download-update',
  QuitAndInstall = 'quit-and-install',
  CheckingForUpdate = 'checking-for-update',
  UpdateAvailable = 'update-available',
  UpdateNotAvailable = 'update-not-available',
  UpdateError = 'update-error',
  DownloadProgress = 'download-progress',
  UpdateDownloaded = 'update-downloaded',
  // Audiobookshelf Proxy
  AudiobookshelfRequest = 'audiobookshelf-request',
}

export type OverlayColors = {
  color: string
  symbol: string
  bgColor: string
}

export type PlayerStatePayload = {
  isPlaying: boolean
  hasPrevious: boolean
  hasNext: boolean
  hasSonglist: boolean
}

export type PlayerStateListenerActions =
  | 'togglePlayPause'
  | 'skipBackwards'
  | 'skipForward'
  | 'toggleShuffle'
  | 'toggleRepeat'

export interface IKumaFlowAPI {
  enterFullScreen: () => void
  exitFullScreen: () => void
  isFullScreen: () => Promise<boolean>
  fullscreenStatusListener: (func: (status: boolean) => void) => void
  removeFullscreenStatusListener: () => void
  isMaximized: () => Promise<boolean>
  maximizedStatusListener: (func: (status: boolean) => void) => void
  removeMaximizedStatusListener: () => void
  toggleMaximize: (isMaximized: boolean) => void
  toggleMinimize: () => void
  closeWindow: () => void
  setTitleBarOverlayColors: (colors: OverlayColors) => void
  setNativeTheme: (isDark: boolean) => void
  downloadFile: (payload: IDownloadPayload) => void
  downloadCompletedListener: (func: (fileId: string) => void) => void
  downloadFailedListener: (func: (fileId: string) => void) => void
  updatePlayerState: (payload: PlayerStatePayload) => void
  playerStateListener: (
    func: (state: PlayerStateListenerActions) => void,
  ) => void
  setDiscordRpcActivity: (payload: RpcPayload) => void
  clearDiscordRpcActivity: () => void
  saveAppSettings: (payload: ISettingPayload) => void
  checkForUpdates: () => Promise<UpdateCheckResult | null>
  downloadUpdate: () => void
  quitAndInstall: () => void
  onUpdateAvailable: (callback: (info: UpdateInfo) => void) => void
  onUpdateNotAvailable: (callback: () => void) => void
  onUpdateError: (callback: (error: Error) => void) => void
  onDownloadProgress: (callback: (progress: ProgressInfo) => void) => void
  onUpdateDownloaded: (callback: (info: UpdateDownloadedEvent) => void) => void
  // Audiobookshelf Proxy
  audiobookshelfRequest: (
    url: string,
    method: string,
    body?: any,
    apiKey?: string,
  ) => Promise<any>
  // External fetch proxy (for CORS)
  fetchExternal: (url: string) => Promise<any>
  // Системное шифрование секретов (Electron safeStorage)
  secureStore: {
    available: () => Promise<boolean>
    encrypt: (plain: string) => Promise<{ ok: boolean; value?: string }>
    decrypt: (payload: string) => Promise<{ ok: boolean; value?: string }>
  }
  // Dev-only: креды Subsonic из установленного плеера (автологин без ввода)
  devSeedCredentials?: () => Promise<{
    url: string
    username: string
    password: string
    authType: 'token' | 'password'
  } | null>
  // Tray menu events
  onOpenSearch: (callback: () => void) => void
  onGenerateMyWave: (callback: () => void) => void
  onGenerateTrends: (callback: () => void) => void
  onShuffleAll: (callback: () => void) => void
  onOpenSettings: (callback: () => void) => void
  onOpenAbout: (callback: () => void) => void
  onSetSleepTimer: (callback: (minutes: number) => void) => void
  onGenerateArtistRadio: (callback: () => void) => void
  // Yandex Music
  yandexMusicAuth: (login: string, password: string) => Promise<any>
  yandexMusicApi: (payload: { endpoint: string; token: string; params?: Record<string, string> }) => Promise<any>
  // Last.fm Scrobble (через Electron для обхода CORS)
  lastFmScrobble: (url: string, method: string, body: string) => Promise<any>
  // Local Music
  selectFolderDialog: () => Promise<string | null>
  scanLocalFolder: (folderPath: string) => Promise<{ tracks: string[]; errors: string[] }>
  getAudioMetadata: (filePath: string) => Promise<any>
  getLocalCoverBlob: (filePath: string) => Promise<{ data: string; format: string } | null>
  streamLocalFile: (filePath: string) => Promise<string | null>
  getLocalCoverArt: (filePath: string) => Promise<string | null>
  // Remote Control
  remoteControl: {
    start: (portOrOpts?: number | { port?: number; host?: string }) => Promise<any>
    stop: () => Promise<any>
    getStatus: () => Promise<any>
    getUrl: () => Promise<string>
    getAllIps: () => Promise<{ ip: string; iface: string; internal?: boolean }[]>
    getAllUrls: () => Promise<{ ip: string; iface: string; url: string }[]>
    setIp: (ip: string) => Promise<boolean>
    setPort: (port: number) => Promise<boolean>
    getPort: () => Promise<number>
    setPin: (pin: string) => Promise<boolean>
    hasPin: () => Promise<boolean>
    setSubsonicUrl: (url: string, username: string, password: string, authType: 'token' | 'password') => Promise<boolean>
    hasSavedCredentials: () => Promise<boolean>
    loadSettings: () => Promise<{ enabled?: boolean; port?: number; ip?: string; hasPin?: boolean }>
  }
  // DLNA
  dlna: {
    start: (port?: number) => Promise<boolean>
    stop: () => Promise<void>
    scan: () => Promise<any[]>
    cast: (device: any, songId: string) => Promise<boolean>
    getCurrentDevice: () => any
  }
  // Команды remote-control из главного процесса. preload их выставляет
  // (см. preload/index.ts), а player.tsx их вызывает — в типе их не было.
  onRemoteCommand: (callback: (cmd: string, ...args: unknown[]) => void) => void
  removeRemoteCommandListener: () => void
}
