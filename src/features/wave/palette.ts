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
