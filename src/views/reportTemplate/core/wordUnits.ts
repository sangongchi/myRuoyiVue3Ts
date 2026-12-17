/** Word 导出单位换算：模板使用 mm/px，docx 使用 twip/half-point/EMU */

const TWIP_PER_MM = 1440 / 25.4
const EMU_PER_MM = 36000

/** mm → twip（1/1440 英寸） */
export function mmToTwip(mm: number): number {
  return Math.round(mm * TWIP_PER_MM)
}

/** CSS 像素（96dpi）→ twip */
export function pxToTwip(px: number): number {
  return Math.round(px * 0.75 * 20)
}

/** CSS 像素（96dpi）→ half-point（docx 字号单位） */
export function pxToHalfPoint(px: number): number {
  return Math.round(px * 0.75 * 2)
}

/** mm → CSS 像素（96dpi） */
export function mmToPx(mm: number): number {
  return Math.round((mm * 96) / 25.4)
}

/** mm → EMU（浮动图片偏移单位） */
export function mmToEmu(mm: number): number {
  return Math.round(mm * EMU_PER_MM)
}

/** 颜色统一成无 # 的十六进制 */
export function hexColor(color: string | undefined, fallback = '000000'): string {
  const value = String(color || '').trim()
  if (!value || value === 'transparent' || value === 'none') return fallback
  if (value.startsWith('#')) {
    const raw = value.slice(1)
    if (raw.length === 3) {
      return raw
        .split('')
        .map(char => `${char}${char}`)
        .join('')
        .toUpperCase()
    }
    return raw.slice(0, 6).toUpperCase()
  }
  if (/^[0-9a-f]{3,6}$/i.test(value)) return value.toUpperCase()
  return fallback
}

/** 是否可用纯色填充（Word 不支持渐变） */
export function isSolidColor(color: string | undefined): boolean {
  const value = String(color || '').trim()
  return Boolean(value) && value !== 'transparent' && value !== 'none' && !value.includes('gradient')
}
