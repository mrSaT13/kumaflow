/**
 * Каталог подкастов — те же источники, что в мобильном kumaflow_podcast:
 *  - iTunes Search API (без ключа)
 *  - Podster.fm (HTML data-page JSON)
 *  - podcast.ru / pc.st (search.pc.st JSON)
 *  - стартовые открытые RSS-фиды
 */

import { fetchPodcastText, generatePodcastId } from './podcast-rss-parser'
import { useAppStore } from '@/store/app.store'

export interface PodcastCatalogItem {
  id: string
  title: string
  author: string
  imageUrl: string
  feedUrl: string
  trackViewUrl?: string
  isCatalog: true
}

export const DEFAULT_PODCAST_FEEDS: Array<{
  title: string
  feedUrl: string
  author: string
  image: string
}> = [
  {
    title: 'Чай с психологом',
    feedUrl: 'https://cloud.mave.digital/73683',
    author: 'Egor Egorov',
    image:
      'https://podster.fm/image-storage/394061/conversions/rlnqrKMy566DlYSO-xl.jpg',
  },
  {
    title: 'У Холмов Есть Подкаст',
    feedUrl: 'https://cloud.mave.digital/33489',
    author: 'У Холмов Есть Подкаст',
    image:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts113/v4/bf/b1/2c/bfb12cd4-f2ac-ace8-3b16-34e5d6033f64/mza_346599430136030555.jpg/600x600bb.jpg',
  },
  {
    title: 'TED Talks Daily',
    feedUrl: 'https://feeds.feedburner.com/tedtalks_video',
    author: 'TED',
    image: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=400',
  },
  {
    title: 'Lex Fridman Podcast',
    feedUrl: 'https://lexfridman.com/feed/podcast/',
    author: 'Lex Fridman',
    image: 'https://images.unsplash.com/photo-1590602847861-f357a8f69e06?w=400',
  },
  {
    title: 'Radiolab',
    feedUrl: 'https://feeds.wnyc.org/radiolab',
    author: 'WNYC Studios',
    image: 'https://images.unsplash.com/photo-1484704849700-f032a568e944?w=400',
  },
]

export function defaultCatalog(): PodcastCatalogItem[] {
  return DEFAULT_PODCAST_FEEDS.map((f) => ({
    id: `catalog-${generatePodcastId(f.feedUrl)}`,
    title: f.title,
    author: f.author,
    imageUrl: f.image,
    feedUrl: f.feedUrl,
    isCatalog: true,
  }))
}

async function searchItunes(query: string): Promise<PodcastCatalogItem[]> {
  try {
    const url = `https://itunes.apple.com/search?media=podcast&term=${encodeURIComponent(
      query.trim(),
    )}&limit=15&country=US&entity=podcast`
    const body = await fetchPodcastText(url)
    const data = JSON.parse(body) as { results?: any[] }
    return (data.results ?? [])
      .map((e) => ({
        id: `itunes-${e.collectionId ?? e.feedUrl}`,
        title: String(e.collectionName ?? 'Unknown'),
        author: String(e.artistName ?? ''),
        imageUrl: String(e.artworkUrl600 ?? e.artworkUrl100 ?? ''),
        feedUrl: String(e.feedUrl ?? ''),
        trackViewUrl: e.trackViewUrl ? String(e.trackViewUrl) : undefined,
        isCatalog: true as const,
      }))
      .filter((r) => !!r.feedUrl)
  } catch {
    return []
  }
}

async function searchPodster(query: string): Promise<PodcastCatalogItem[]> {
  try {
    const html = await fetchPodcastText(
      `https://podster.fm/search?query=${encodeURIComponent(query.trim())}`,
    )
    const m = html.match(/data-page="([^"]+)"/)
    if (!m) return []
    const jsonStr = m[1]
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&#039;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
    const j = JSON.parse(jsonStr)
    const props = j?.props
    const dataList: any[] = props?.podcastsInitial?.data ?? []
    return dataList
      .map((raw) => {
        const cover = raw?.cover_image ?? {}
        const authors: any[] = Array.isArray(raw?.authors) ? raw.authors : []
        return {
          id: `podster-${raw?.id ?? raw?.rss_url}`,
          title: String(raw?.name ?? 'Unknown'),
          author: String(authors[0]?.name ?? ''),
          imageUrl: String(cover.xl ?? cover.md ?? cover.sm ?? ''),
          feedUrl: String(raw?.rss_url ?? ''),
          trackViewUrl: raw?.show_url ? String(raw.show_url) : undefined,
          isCatalog: true as const,
        }
      })
      .filter((r) => !!r.feedUrl)
      .slice(0, 10)
  } catch {
    return []
  }
}

async function searchPcSt(query: string): Promise<PodcastCatalogItem[]> {
  try {
    const body = await fetchPodcastText(
      `https://search.pc.st/?q=${encodeURIComponent(query.trim())}`,
    )
    const data = JSON.parse(body) as { result?: any[] }
    return (data.result ?? [])
      .map((m) => ({
        id: `pcst-${m.rss ?? m.title}`,
        title: String(m.title ?? 'Unknown'),
        author: '',
        imageUrl: String(m.artwork ?? ''),
        feedUrl: String(m.rss ?? ''),
        isCatalog: true as const,
      }))
      .filter((r) => !!r.feedUrl)
      .slice(0, 10)
  } catch {
    return []
  }
}

/** Поиск по всем мобильным каталогам с дедупликацией по feedUrl. */
export async function searchPodcastCatalog(
  query: string,
): Promise<PodcastCatalogItem[]> {
  if (!query.trim()) return []
  const lists = await Promise.all([
    searchItunes(query),
    searchPodster(query),
    searchPcSt(query),
  ])
  const out: PodcastCatalogItem[] = []
  const seen = new Set<string>()
  for (const list of lists) {
    for (const r of list) {
      if (!r.feedUrl || seen.has(r.feedUrl)) continue
      seen.add(r.feedUrl)
      out.push({ ...r, id: `catalog-${generatePodcastId(r.feedUrl)}` })
    }
  }
  return out
}

/** Активен ли внешний сервер подкастов из настроек (старый путь). */
export function isExternalPodcastServiceActive(): boolean {
  try {
    const p = useAppStore.getState().podcasts
    return !!p.active && !!String(p.serviceUrl || '').trim()
  } catch {
    return false
  }
}

export { generatePodcastId }
