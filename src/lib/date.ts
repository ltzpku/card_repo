/**
 * 日期简写识别，规则与原表格「识别日期」列一致：
 *   5        → 本月 5 日（若在今天之后，算上个月）
 *   1128 / 11.28 / 11/28 / 11-28 / 11月28日 → 今年 11 月 28 日（若在今天之后，算去年）
 *   113      → 1 月 13 日
 *   261128   → 2026-11-28
 *   20261128 / 2026.11.28 / 26-11-28 → 带年份的完整日期
 * 返回 YYYY-MM-DD；认不出返回 null。
 */
export function parseDateShorthand(input: string, today: Date = new Date()): string | null {
  const t = input.trim()
  if (!t) return null
  const ty = today.getFullYear()
  const tm = today.getMonth() + 1
  const td = today.getDate()
  const todayNum = ty * 10000 + tm * 100 + td

  let y: number | null = null
  let m: number
  let d: number
  let dayOnly = false

  if (/^\d+$/.test(t)) {
    const n = t.length
    if (n <= 2) {
      m = tm
      d = Number(t)
      dayOnly = true
    } else if (n === 3) {
      m = Number(t.slice(0, 1))
      d = Number(t.slice(1))
    } else if (n === 4) {
      m = Number(t.slice(0, 2))
      d = Number(t.slice(2))
    } else if (n === 6) {
      y = 2000 + Number(t.slice(0, 2))
      m = Number(t.slice(2, 4))
      d = Number(t.slice(4))
    } else if (n === 8) {
      y = Number(t.slice(0, 4))
      m = Number(t.slice(4, 6))
      d = Number(t.slice(6))
    } else return null
  } else {
    const parts = t.split(/[^0-9]+/).filter(Boolean).map(Number)
    if (parts.length === 2) {
      ;[m, d] = parts
    } else if (parts.length === 3) {
      y = parts[0] < 100 ? 2000 + parts[0] : parts[0]
      ;[, m, d] = parts
    } else return null
  }

  if (y === null) {
    y = ty
    if (!valid(y, m, d)) return null
    if (y * 10000 + m * 100 + d > todayNum) {
      if (dayOnly) {
        m -= 1
        if (m === 0) {
          m = 12
          y -= 1
        }
      } else {
        y -= 1
      }
    }
  }
  if (!valid(y, m, d)) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

function valid(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

export function todayISO(today: Date = new Date()): string {
  return `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
}

export function daysBetween(aISO: string, bISO: string): number {
  return Math.round((Date.parse(bISO) - Date.parse(aISO)) / 86400000)
}
