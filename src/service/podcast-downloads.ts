/**
 * Скачанные эпизоды подкастов: аудио лежит в Cache Storage, метаданные —
 * в localStorage. Используется вкладкой «Скачанное» и кнопкой скачивания
 * на странице подкаста.
 */

export interface PodcastDownload {
  id: string
  podcastId: string
  podcastTitle: string
  title: string
  audioUrl: string
  imageUrl: string
  duration: number
  downloadedAt: number
}

const META_KEY = 'kumaflow-podcast-downloads'
const CACHE_NAME = 'kumaflow-podcast-audio'

export function listPodcastDownloads(): PodcastDownload[] {
  try {
    const raw = localStorage.getItem(META_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? (arr as PodcastDownload[]) : []
  } catch {
    return []
  }
}

function saveDownloads(list: PodcastDownload[]) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(list))
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent('podcast-downloads-changed'))
  } catch {
    /* ignore */
  }
}

export async function downloadPodcastEpisode(
  episode: {
    id: string
    title: string
    audioUrl: string
    duration?: number
    imageUrl?: string
  },
  podcast: { id: string; title: string; imageUrl?: string },
): Promise<PodcastDownload> {
  if (!episode.audioUrl) throw new Error('Нет ссылки на аудио')
  const existing = listPodcastDownloads().find((d) => d.id === episode.id)
  if (existing) return existing
  const res = await fetch(episode.audioUrl)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const blob = await res.blob()
  if ('caches' in window) {
    const cache = await caches.open(CACHE_NAME)
    await cache.put(
      episode.audioUrl,
      new Response(blob, {
        headers: { 'Content-Type': blob.type || 'audio/mpeg' },
      }),
    )
  }
  const meta: PodcastDownload = {
    id: episode.id,
    podcastId: podcast.id,
    podcastTitle: podcast.title,
    title: episode.title,
    audioUrl: episode.audioUrl,
    imageUrl: episode.imageUrl || podcast.imageUrl || '',
    duration: Math.round(episode.duration || 0),
    downloadedAt: Date.now(),
  }
  const next = [...listPodcastDownloads().filter((d) => d.id !== meta.id), meta]
  saveDownloads(next)
  return meta
}

export async function deletePodcastDownload(download: PodcastDownload) {
  if ('caches' in window) {
    try {
      const cache = await caches.open(CACHE_NAME)
      await cache.delete(download.audioUrl)
    } catch {
      /* ignore */
    }
  }
  saveDownloads(listPodcastDownloads().filter((d) => d.id !== download.id))
}

export async function getPodcastDownloadBlobUrl(
  download: PodcastDownload,
): Promise<string | null> {
  if (!('caches' in window)) return null
  try {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(download.audioUrl)
    if (!hit) return null
    const blob = await hit.blob()
    return URL.createObjectURL(blob)
  } catch {
    return null
  }
}
