/**
 * KumaFlow 1.17.0 — 4-цветная палитра «Моей волны» (порт мобильной 3.7.88).
 *
 * Порядок источников: акцент обложки → цвет жанра → детерминированный оттенок
 * от id трека. Палитра всегда из четырёх живых цветов: базовый + сдвиги
 * [0, +24, −34, +52]°, четвёртый подмешивает акцент темы (сосед по кругу),
 * чтобы волна не выглядела «однотонной заливкой».
 */

export type WavePalette = [string, string, string, string]

const HUE_SHIFTS = [0, 24, -34, 52]

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function parseHex(hex: string | null | undefined): [number, number, number] | null {
  if (!hex) return null
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d > 1e-6) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60
    else if (max === g) h = ((b - r) / d + 2) * 60
    else h = ((r - g) / d + 4) * 60
  }
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  return [h, s, l]
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360
  const ss = clamp(s, 0, 1)
  const ll = clamp(l, 0, 1)
  const c = (1 - Math.abs(2 * ll - 1)) * ss
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1))
  const m = ll - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (hh < 60) [r, g, b] = [c, x, 0]
  else if (hh < 120) [r, g, b] = [x, c, 0]
  else if (hh < 180) [r, g, b] = [0, c, x]
  else if (hh < 240) [r, g, b] = [0, x, c]
  else if (hh < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const to = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${to(r)}${to(g)}${to(b)}`
}

/** Приводим цвет к «живому» виду: серые обложки не должны гасить волну. */
function makeVivid(h: number, s: number, l: number): [number, number, number] {
  const sat = s >= 0.3 ? 0.65 : clamp(s < 0.3 ? 0.52 + s : s, 0.52, 0.92)
  const light = clamp(l, 0.4, 0.62)
  return [h, sat, light]
}

function lerpHex(a: string, b: string, t: number): string {
  const ca = parseHex(a)
  const cb = parseHex(b)
  if (!ca || !cb) return a
  const mix = (i: number) => Math.round((ca[i] + (cb[i] - ca[i]) * t) * 255)
  return `#${[mix(0), mix(1), mix(2)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`
}

/** Детерминированный оттенок по id: один и тот же трек — один и тот же цвет. */
export function hueFromId(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h) % 360
}

/** Базовая 4-ка из одного цвета + акцент темы (сосед для четвёртого слота). */
export function completePalette(
  baseHex: string | null | undefined,
  accentHex?: string | null,
): WavePalette | null {
  const rgb = parseHex(baseHex)
  if (!rgb) return null
  const [h0, s0, l0] = rgbToHsl(...rgb)
  const [h, s, l] = makeVivid(h0, s0, l0)
  const colors = HUE_SHIFTS.map((shift) => hslToHex(h + shift, s, l))
  if (accentHex) colors[3] = lerpHex(colors[3], accentHex, 0.3)
  return colors as WavePalette
}

/** Палитра волны: обложка → жанр → хеш трека. */
export function paletteForTrack(params: {
  cover?: string | null
  genre?: string | null
  id?: string | null
  genreColor?: string | null
  themeAccent?: string | null
}): WavePalette {
  const { cover, genreColor, id, themeAccent } = params
  const fromCover = completePalette(cover, themeAccent)
  if (fromCover) return fromCover
  const fromGenre = completePalette(genreColor, themeAccent)
  if (fromGenre) return fromGenre
  const hue = hueFromId(id ?? pensieveSeed(params.genre ?? ''))
  return completePalette(hslToHex(hue, 0.65, 0.52), themeAccent) ?? [
    '#6d5efc',
    '#a855f7',
    '#ec4899',
    '#38bdf8',
  ]
}

/** Сид для случая «нет ни обложки, ни жанра, ни id». */
function pensieveSeed(text: string): string {
  return text || 'kumaflow-wave'
}

/* ------------------------------------------------------ обложка: реальные цвета */

interface CoverCandidate {
  hex: string
  h: number
  s: number
  l: number
  weight: number
}

const coverPaletteCache = new Map<string, WavePalette | null>()

function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

function normalizeCoverColor(c: { h: number; s: number; l: number }): string {
  // Как мобильный _makeVivid: не даём цвету быть серым или почти чёрным,
  // но сохраняем его собственный оттенок (без hue-сдвигов).
  const s = clamp(Math.max(c.s, 0.56), 0.5, 0.9)
  const l = clamp(c.l, 0.42, 0.64)
  return hslToHex(c.h, s, l)
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    let done = false
    const finish = (fn: () => void) => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      fn()
    }
    const timer = window.setTimeout(
      () => finish(() => reject(new Error('cover image timeout'))),
      4000,
    )
    img.onload = () => finish(() => resolve(img))
    img.onerror = () => finish(() => reject(new Error('cover image error')))
    img.decoding = 'async'
    img.src = src
  })
}

async function computeCoverPalette(
  src: string,
  themeAccent?: string | null,
): Promise<WavePalette | null> {
  try {
    const img = await loadImage(src)
    if (!img.naturalWidth || !img.naturalHeight) return null
    const SIZE = 48
    const canvas = document.createElement('canvas')
    canvas.width = SIZE
    canvas.height = SIZE
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, SIZE, SIZE)
    let data: Uint8ClampedArray
    try {
      data = ctx.getImageData(0, 0, SIZE, SIZE).data
    } catch {
      // canvas tainted (CORS) — без реальных цветов, останется фолбэк
      return null
    }

    // Группируем пиксели в 24 корзины по оттенку, отбрасываем серые/тёмные.
    const buckets = new Map<
      number,
      { r: number; g: number; b: number; weight: number; h: number; s: number; l: number }
    >()
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3]
      if (a < 128) continue
      const r = data[i] / 255
      const g = data[i + 1] / 255
      const b = data[i + 2] / 255
      const [h, s, l] = rgbToHsl(r, g, b)
      if (l < 0.08 || l > 0.92 || s < 0.14) continue
      // Вес: насыщенные и средние по яркости заметнее для глаза
      const weight = s * (0.55 + 0.45 * (1 - Math.abs(l - 0.5) * 2))
      const key = Math.floor(h / 15) % 24
      const bkt = buckets.get(key)
      if (bkt) {
        bkt.r += r
        bkt.g += g
        bkt.b += b
        bkt.weight += weight
        // средние h/s/l посчитаем позже из rgb
      } else {
        buckets.set(key, { r, g, b, weight, h, s, l })
      }
    }
    if (buckets.size === 0) return null

    const totalWeight = Array.from(buckets.values()).reduce(
      (sum, b) => sum + b.weight,
      0,
    )
    const candidates: CoverCandidate[] = Array.from(buckets.values())
      .map((b) => {
        const [h, s, l] = rgbToHsl(b.r / b.weight, b.g / b.weight, b.b / b.weight)
        return {
          hex: normalizeCoverColor({ h, s, l }),
          h,
          s,
          l,
          weight: b.weight / totalWeight,
        }
      })
      .filter((c) => c.weight >= 0.015)
      .sort((a, b) => b.weight * (0.5 + b.s) - a.weight * (0.5 + a.s))

    if (candidates.length === 0) return null

    const picked: CoverCandidate[] = [candidates[0]]
    while (picked.length < 4) {
      let best: CoverCandidate | null = null
      let bestScore = -1
      let bestMinDist = 0
      for (const c of candidates) {
        if (picked.some((p) => p.hex === c.hex && hueDistance(p.h, c.h) < 12)) {
          continue
        }
        const minDist = Math.min(...picked.map((p) => hueDistance(p.h, c.h)))
        if (minDist < 24) continue
        const weightScore = Math.pow(Math.min(1, c.weight * 6), 0.5)
        const score = weightScore * 0.55 + (minDist / 180) * 0.45
        if (score > bestScore) {
          bestScore = score
          best = c
          bestMinDist = minDist
        }
      }
      if (!best || bestMinDist < 26) break
      picked.push(best)
    }

    // Однотонные обложки не дают реального разнообразия — пусть сработает
    // старый фолбэк со сдвигами оттенка.
    if (picked.length < 2) return null

    const colors: string[] = picked.map((c) => c.hex)

    // Добиваем до 4 цветов: сдвиги от базового + акцент темы.
    while (colors.length < 3) {
      const base = parseHex(colors[0])!
      const [h, s, l] = rgbToHsl(base[0], base[1], base[2])
      colors.push(
        normalizeCoverColor({
          h: h + (colors.length === 1 ? 24 : -34),
          s,
          l,
        }),
      )
    }
    if (colors.length < 4) {
      const base = parseHex(colors[0])!
      const [h, s, l] = rgbToHsl(base[0], base[1], base[2])
      const shifted = normalizeCoverColor({ h: h + 52, s, l })
      colors.push(
        themeAccent ? lerpHex(shifted, themeAccent, 0.3) : shifted,
      )
    }

    return [colors[0], colors[1], colors[2], colors[3]] as WavePalette
  } catch {
    return null
  }
}

/**
 * Реальная 4-цветная палитра из обложки (порт идеи мобильного
 * PaletteGenerator): доминирующий цвет + до трёх контрастных по оттенку
 * цветов с самой обложки. null — если обложка недоступна/однотонная,
 * тогда вызывающий код использует старый фолбэк.
 */
export async function extractCoverPalette(
  src: string | null | undefined,
  themeAccent?: string | null,
): Promise<WavePalette | null> {
  if (!src) return null
  const key = `${src}|${themeAccent ?? ''}`
  if (coverPaletteCache.has(key)) return coverPaletteCache.get(key) ?? null
  const palette = await computeCoverPalette(src, themeAccent)
  coverPaletteCache.set(key, palette)
  if (coverPaletteCache.size > 120) {
    const first = coverPaletteCache.keys().next().value
    if (first) coverPaletteCache.delete(first)
  }
  return palette
}

/** CSS-градиент из 4-х цветов для оверлея/капсул. */
export function paletteGradient(
  palette: WavePalette,
  angle = 135,
  alpha = 1,
): string {
  const withAlpha = (hex: string) => {
    if (alpha >= 1) return hex
    const rgb = parseHex(hex)
    if (!rgb) return hex
    return `rgba(${rgb.map((v) => Math.round(v * 255)).join(', ')}, ${alpha})`
  }
  return `linear-gradient(${angle}deg, ${palette.map(withAlpha).join(', ')})`
}
