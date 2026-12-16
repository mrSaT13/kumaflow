/**
 * Парсер подкастов KumaFlow (порт мобильного пакета kumaflow_podcast):
 * - RSS 2.0 + Atom (<feed>/<entry>)
 * - пространства имён itunes:/podcast:/dc: (author, summary, duration, image)
 * - duration в секундах/MM:SS/H:MM:SS, RFC822/RFC1123/ISO даты
 * - discovery RSS-ссылки внутри HTML (podster, castbox, <link rel=alternate>,
 *   generic "rss":"https://...") — Apple/Spotify/каталоги отдают страницу.
 * - стабильные ID эпизодов (hash guid|audioUrl), чтобы офлайн-загрузки не
 *   терялись при повторном парсинге фида.
 */

import { LocalPodcast } from '@/store/local-podcasts.store'

export interface PodcastFromRSS {
  title: string
  author: string
  description: string
  imageUrl: string
  rssUrl: string
  link?: string
}

export interface ParsedPodcastEpisode {
  id: string
  title: string
  description: string
  pubDate: string
  duration: string
  durationSeconds: number
  audioUrl: string
  audioType: string
  guid?: string
  imageUrl?: string
  isLocal: true
}

/* ------------------------------------------------------------------ utils */

function fnv1a(value: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

export function generatePodcastId(feedUrl: string): string {
  return `podcast-${fnv1a(feedUrl.trim().toLowerCase())}`
}

export function generateEpisodeId(
  podcastId: string,
  index: number,
  opts: { guid?: string; audioUrl?: string } = {},
): string {
  const key = (opts.guid || '').trim() || (opts.audioUrl || '').trim()
  if (key) return `ep-${fnv1a(`${podcastId}|${key}`)}`
  return `local-ep-${podcastId}-${index}`
}

function stripHtml(s: string): string {
  if (!s) return ''
  const decoded = s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
  return decoded.trim()
}

function looksLikeHtml(s: string): boolean {
  const t = s.trimLeft().toLowerCase()
  return (
    t.startsWith('<!doctype html') ||
    t.startsWith('<html') ||
    (t.includes('<head') && t.includes('<body'))
  )
}

export function looksLikeRss(s: string): boolean {
  const t = s.trimLeft().toLowerCase()
  return (
    t.includes('<rss') ||
    t.includes('<channel') ||
    t.includes('<feed') ||
    t.includes('<rdf:rdf')
  )
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
}

/** RFC822 / RFC1123 / ISO дата -> ISO-строка (или ''). */
export function parsePodcastDate(raw: string): string {
  const s = (raw || '').trim()
  if (!s) return ''
  const quick = new Date(s)
  if (!Number.isNaN(quick.getTime())) return quick.toISOString()
  const m = s.match(
    /(?:[A-Za-z]{3,9},?\s*)?(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([+-]\d{4}|[A-Za-z]{1,5})?/,
  )
  if (!m) return ''
  const day = parseInt(m[1], 10) || 1
  const month = MONTHS[m[2].toLowerCase().slice(0, 3)] || 1
  const year = parseInt(m[3], 10) || 1970
  const hour = parseInt(m[4], 10) || 0
  const minute = parseInt(m[5], 10) || 0
  const second = parseInt(m[6] || '0', 10) || 0
  let ms = Date.UTC(year, month - 1, day, hour, minute, second)
  const tz = m[7]
  if (tz && /^[+-]\d{4}$/.test(tz)) {
    const sign = tz.startsWith('-') ? -1 : 1
    const hh = parseInt(tz.slice(1, 3), 10) || 0
    const mm = parseInt(tz.slice(3, 5), 10) || 0
    ms -= sign * (hh * 60 + mm) * 60000
  }
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

export function parsePodcastDuration(raw: string): number {
  const s = (raw || '').trim()
  if (!s) return 0
  if (s.includes(':')) {
    const parts = s.split(':').map((p) => parseInt(p, 10) || 0)
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if (parts.length === 2) return parts[0] * 60 + parts[1]
    if (parts.length === 1) return parts[0]
  }
  const n = parseFloat(s.replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n) : 0
}

/* ----------------------------------------------------------- RSS discovery */

/** Найти RSS/Atom URL внутри HTML-страницы (podster, castbox, podcast.ru). */
export function extractRssUrlFromHtml(html: string, baseUrl: string): string | null {
  // 1. podster: data-page JSON contains rss_url
  try {
    const dataPageMatch = html.match(/data-page="([^"]+)"/)
    if (dataPageMatch) {
      const jsonStr = dataPageMatch[1]
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&#039;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
      const data = JSON.parse(jsonStr)
      const props = data?.props
      if (props) {
        const podcast = props.podcast
        if (podcast?.rss_url) return String(podcast.rss_url)
        const txt = JSON.stringify(props)
        const m = txt.match(/"rss_url"\s*:\s*"([^"]+)"/)
        if (m) return m[1].replace(/\\\//g, '/')
      }
    }
  } catch {
    /* ignore */
  }

  // 2. castbox: window.__INITIAL_STATE__ = "URI_ENCODED_JSON"
  try {
    const m = html.match(/window\.__INITIAL_STATE__\s*=\s*"([^"]+)"/)
    if (m) {
      const dec = decodeURIComponent(m[1])
      const j = JSON.parse(dec)
      const chInfo = j?.ch?.chInfo
      if (chInfo?.rss_url) return String(chInfo.rss_url)
      const m2 = dec.match(/"rss_url"\s*:\s*"([^"]+)"/)
      if (m2) return m2[1].replace(/\\\//g, '/')
    }
  } catch {
    /* ignore */
  }

  // 3. <link rel="alternate" type="application/rss+xml" href="...">
  try {
    const linkTags = html.match(/<link[^>]*>/gi) ?? []
    for (const tag of linkTags) {
      const low = tag.toLowerCase()
      if (!low.includes('application/rss+xml') && !low.includes('application/atom+xml')) {
        continue
      }
      const hrefMatch = tag.match(/href="([^"]+)"/) || tag.match(/href='([^']+)'/)
      let href = hrefMatch?.[1]
      if (href) {
        href = href.trim()
        if (!/^https?:/i.test(href)) {
          try {
            href = new URL(href, baseUrl).toString()
          } catch {
            /* ignore */
          }
        }
        return href
      }
    }
  } catch {
    /* ignore */
  }

  // 4. generic "rss":"https://..." (podcast.ru / pc.st)
  try {
    const m = html.match(/"rss"\s*:\s*"([^"]+)"/)
    if (m) {
      const rss = m[1].replace(/\\\//g, '/')
      if (/^https?:/i.test(rss)) return rss
    }
  } catch {
    /* ignore */
  }

  return null
}

/* ------------------------------------------------------------- fetch content */

export async function fetchPodcastText(url: string): Promise<string> {
  // В Electron — через main (обход CORS); fetch-external возвращает JSON или {_raw}.
  const win = typeof window !== 'undefined' ? (window as any) : null
  if (win?.api?.fetchExternal) {
    const result = await win.api.fetchExternal(url)
    if (typeof result === 'string') return result
    if (result && typeof result._raw === 'string') return result._raw
    if (result) return JSON.stringify(result)
  }
  if (win?.electronAPI?.fetchExternal) {
    const result = await win.electronAPI.fetchExternal(url)
    if (typeof result === 'string') return result
    if (result?._raw) return result._raw
  }
  const response = await fetch(url, { headers: { Accept: 'application/rss+xml, application/xml, text/xml, */*' } })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return await response.text()
}

/* --------------------------------------------------------------- DOM helpers */

function localName(el: Element): string {
  return (el.localName || el.nodeName.split(':').pop() || '').toLowerCase()
}

function directChild(root: Element, local: string): Element | null {
  for (const child of Array.from(root.children)) {
    if (localName(child) === local) return child
  }
  return null
}

function directText(root: Element, local: string): string {
  const el = directChild(root, local)
  return el?.textContent?.trim() ?? ''
}

function childText(root: Element, local: string, ns?: string): string {
  if (ns) {
    for (const child of Array.from(root.children)) {
      if (localName(child) === local && (child.prefix || '').toLowerCase() === ns) {
        return child.textContent?.trim() ?? ''
      }
    }
  }
  const direct = directText(root, local)
  if (direct) return direct
  const all = Array.from(root.getElementsByTagName('*'))
  for (const el of all) {
    if (localName(el) === local) return el.textContent?.trim() ?? ''
  }
  return ''
}

function findElements(root: Element, local: string): Element[] {
  return Array.from(root.getElementsByTagName('*')).filter(
    (el) => localName(el) === local,
  )
}

function parseXml(content: string, label: string): Document {
  const parser = new DOMParser()
  const doc = parser.parseFromString(content, 'text/xml')
  const err = doc.getElementsByTagName('parsererror')
  if (err.length > 0) throw new Error(`Invalid ${label}: parse error`)
  return doc
}

/* --------------------------------------------------------------- podcast */

export function parsePodcastFromXML(xml: string, url: string): PodcastFromRSS {
  const doc = parseXml(xml, 'RSS')
  const channel =
    findElements(doc.documentElement, 'channel')[0] ??
    findElements(doc.documentElement, 'feed')[0] ??
    doc.documentElement
  const title = childText(channel, 'title') || 'Unknown Podcast'
  let author = childText(channel, 'author')
  if (!author) author = childText(channel, 'author', 'itunes')
  if (!author) author = childText(channel, 'creator')
  if (!author) author = childText(channel, 'creator', 'dc')
  if (!author) author = 'Unknown Author'

  let description = childText(channel, 'description')
  if (!description) description = childText(channel, 'summary', 'itunes')
  if (!description) description = childText(channel, 'summary')
  if (!description) description = childText(channel, 'subtitle', 'itunes')

  let imageUrl = ''
  // itunes:image / podcast:image (href attr)
  for (const el of Array.from(channel.children)) {
    if (localName(el) === 'image' && (el.prefix || '').toLowerCase() === 'itunes') {
      imageUrl = el.getAttribute('href') ?? ''
      if (imageUrl) break
    }
    if (localName(el) === 'image' && (el.prefix || '').toLowerCase() === 'podcast') {
      if (!imageUrl) imageUrl = el.getAttribute('href') ?? ''
    }
  }
  if (!imageUrl) {
    for (const imgEl of findElements(channel, 'image')) {
      if (imgEl.getAttribute('href')) {
        imageUrl = imgEl.getAttribute('href')!
        break
      }
      const urlEl = directChild(imgEl, 'url') ?? findElements(imgEl, 'url')[0]
      if (urlEl?.textContent?.trim()) {
        imageUrl = urlEl.textContent.trim()
        break
      }
    }
  }
  const link =
    channel.getAttribute('href') ||
    childText(channel, 'link') ||
    ''

  return {
    title: stripHtml(title),
    author: stripHtml(author),
    description: stripHtml(description),
    imageUrl,
    rssUrl: url,
    link: link || undefined,
  }
}

export function parsePodcastFromHTML(html: string, url: string): PodcastFromRSS {
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  const title =
    doc.querySelector('h1')?.textContent?.trim() ||
    doc.querySelector('title')?.textContent?.trim() ||
    'Unknown Podcast'
  const author =
    doc.querySelector('[rel="author"]')?.textContent?.trim() ||
    doc.querySelector('.author')?.textContent?.trim() ||
    doc.querySelector('[itemprop="name"]')?.textContent?.trim() ||
    title
  const description =
    doc.querySelector('meta[name="description"]')?.getAttribute('content') ||
    doc.querySelector('[itemprop="description"]')?.textContent?.trim() ||
    doc.querySelector('.description')?.textContent?.trim() ||
    ''
  let imageUrl = ''
  const ogImage = doc
    .querySelector('meta[property="og:image"]')
    ?.getAttribute('content')
  const twitterImage = doc
    .querySelector('meta[name="twitter:image"]')
    ?.getAttribute('content')
  const img = doc.querySelector('img[alt*="podcast" i], img[alt*="Podcast" i]')
  if (ogImage) imageUrl = ogImage
  else if (twitterImage) imageUrl = twitterImage
  else if (img?.getAttribute('src')) imageUrl = img.getAttribute('src')!

  return {
    title: stripHtml(title),
    author: stripHtml(author),
    description: stripHtml(description),
    imageUrl,
    rssUrl: url,
  }
}

/** Ссылка на страницу/каталог -> RSS URL (если внутри HTML есть discovery). */
export async function discoverRssUrl(inputUrl: string): Promise<string | null> {
  const content = await fetchPodcastText(inputUrl)
  if (looksLikeRss(content)) return inputUrl
  if (looksLikeHtml(content)) {
    const rss = extractRssUrlFromHtml(content, inputUrl)
    if (rss) return rss
  }
  return null
}

export async function parsePodcastFromRSS(rssUrl: string): Promise<PodcastFromRSS> {
  const content = await fetchPodcastText(rssUrl)
  return parsePodcastFromRSSContent(content, rssUrl)
}

export async function parsePodcastFromRSSContent(
  content: string,
  sourceUrl: string,
): Promise<PodcastFromRSS> {
  const trimmed = content.trim()
  if (looksLikeHtml(trimmed) && !looksLikeRss(trimmed)) {
    const discovered = extractRssUrlFromHtml(trimmed, sourceUrl)
    if (discovered) {
      const rssContent = await fetchPodcastText(discovered)
      if (looksLikeRss(rssContent)) {
        return parsePodcastFromXML(rssContent, discovered)
      }
    }
    return parsePodcastFromHTML(trimmed, sourceUrl)
  }
  if (looksLikeRss(trimmed) || trimmed.startsWith('<?xml')) {
    return parsePodcastFromXML(trimmed, sourceUrl)
  }
  throw new Error('Invalid RSS feed')
}

/* --------------------------------------------------------------- episodes */

export function parseEpisodesFromRSSContent(
  rssContent: string,
  podcastId = '',
): ParsedPodcastEpisode[] {
  const doc = parseXml(rssContent, 'RSS')
  const channel =
    findElements(doc.documentElement, 'channel')[0] ??
    findElements(doc.documentElement, 'feed')[0]
  if (!channel) return []

  const items = Array.from(channel.children).filter(
    (el) => localName(el) === 'item',
  )
  const entries = Array.from(channel.children).filter(
    (el) => localName(el) === 'entry',
  )
  const nodes = items.length > 0 ? items : entries
  const pid = podcastId || 'podcast'
  const episodes: ParsedPodcastEpisode[] = []

  nodes.forEach((item, index) => {
    const title =
      stripHtml(childText(item, 'title')) || `Episode ${index + 1}`
    let desc = childText(item, 'description')
    if (!desc) desc = childText(item, 'summary', 'itunes')
    if (!desc) desc = childText(item, 'summary')
    if (!desc) desc = childText(item, 'content', 'content')

    const pubRaw =
      childText(item, 'pubDate') ||
      childText(item, 'published') ||
      childText(item, 'updated')
    const pubDate = parsePodcastDate(pubRaw)

    const durationRaw = childText(item, 'duration', 'itunes') || childText(item, 'duration')
    const durationSeconds = parsePodcastDuration(durationRaw)

    // enclosure / Atom link rel=enclosure
    let audioUrl = ''
    let audioType = ''
    for (const enc of findElements(item, 'enclosure')) {
      const url = enc.getAttribute('url') || enc.getAttribute('href') || ''
      if (url) {
        audioUrl = url
        audioType = enc.getAttribute('type') || ''
        break
      }
    }
    if (!audioUrl) {
      for (const link of findElements(item, 'link')) {
        if ((link.getAttribute('rel') || '').toLowerCase() === 'enclosure') {
          audioUrl = link.getAttribute('href') || ''
          if (audioUrl) {
            audioType = link.getAttribute('type') || ''
            break
          }
        }
      }
    }
    if (!audioUrl) return // skip items without audio

    let imageUrl: string | undefined
    for (const el of Array.from(item.children)) {
      if (localName(el) === 'image' && (el.prefix || '').toLowerCase() === 'itunes') {
        imageUrl = el.getAttribute('href') || undefined
        break
      }
    }

    const guid = childText(item, 'guid') || childText(item, 'id')
    episodes.push({
      id: generateEpisodeId(pid, index, { guid, audioUrl }),
      title,
      description: stripHtml(desc),
      pubDate,
      duration: durationRaw || (durationSeconds ? String(durationSeconds) : ''),
      durationSeconds,
      audioUrl,
      audioType,
      guid: guid || undefined,
      imageUrl,
      isLocal: true,
    })
  })

  return episodes
}

/** Совместимость: старые вызовы без podcastId. */
export function parseEpisodesFromRSS(rssContent: string) {
  return parseEpisodesFromRSSContent(rssContent)
}

/* --------------------------------------------------------------- factories */

export async function createPodcastFromRSS(rssUrl: string): Promise<LocalPodcast> {
  // Резолвим страницу/каталог -> RSS, парсим подкаст и эпизоды один раз,
  // сразу кладём эпизоды в кэш, чтобы карточку можно было слушать.
  let feedUrl = rssUrl
  let content = await fetchPodcastText(rssUrl)
  if (looksLikeHtml(content) && !looksLikeRss(content)) {
    const discovered = extractRssUrlFromHtml(content, rssUrl)
    if (!discovered) throw new Error('Страница не содержит RSS-ссылки')
    feedUrl = discovered
    content = await fetchPodcastText(discovered)
  }
  const podcastData = parsePodcastFromXML(content, feedUrl)
  const now = Date.now()
  const id = `local-${generatePodcastId(feedUrl)}`
  const episodes = parseEpisodesFromRSSContent(content, id)
  try {
    localStorage.setItem(`podcast-episodes-${id}`, JSON.stringify(episodes))
    localStorage.setItem(`podcast-cache-time-${id}`, String(now))
    localStorage.setItem(`podcast-total-episodes-${id}`, String(episodes.length))
  } catch {
    /* ignore quota */
  }
  return {
    id,
    ...podcastData,
    rssUrl: feedUrl,
    episodeCount: episodes.length,
    createdAt: now,
    lastUpdated: now,
  }
}

