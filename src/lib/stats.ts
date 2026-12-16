import type { CardType, Currency, Rates, Sale } from './types'
import { typeLabel } from './types'

export function toCny(s: Pick<Sale, 'price' | 'currency'>, r: Rates): number {
  if (s.currency === 'USD') return s.price * r.usd_cny
  if (s.currency === 'EUR') return s.price * r.eur_cny
  return s.price
}

export function fromCny(cny: number, c: Currency, r: Rates): number {
  if (c === 'USD') return cny / r.usd_cny
  if (c === 'EUR') return cny / r.eur_cny
  return cny
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const k = s.length >> 1
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2
}

export function quantile(xs: number[], p: number): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const k = (s.length - 1) * p
  const f = Math.floor(k)
  const c = Math.min(f + 1, s.length - 1)
  return s[f] + (s[c] - s[f]) * (k - f)
}

/** 去掉偏离中位数 2.5 倍以上的成交（多半是录错卡种或特殊编号），返回 [保留, 剔除] */
export function splitOutliers<T>(items: T[], value: (x: T) => number, factor = 2.5): [T[], T[]] {
  const m = median(items.map(value))
  if (m === null || items.length < 3) return [items, []]
  const keep: T[] = []
  const drop: T[] = []
  for (const it of items) {
    const v = value(it)
    ;(v > m * factor || v < m / factor ? drop : keep).push(it)
  }
  return [keep, drop]
}

export interface Summary {
  n: number
  median: number | null
  mean: number | null
  min: number | null
  max: number | null
  median90: number | null
  n90: number
  spread: number | null // (Q3-Q1)/中位数，越小越稳定
}

export function summarize(salesCny: { cny: number; sold_on: string }[], todayISO: string): Summary {
  const v = salesCny.map((s) => s.cny)
  const cutoff = new Date(Date.parse(todayISO) - 90 * 86400000).toISOString().slice(0, 10)
  const v90 = salesCny.filter((s) => s.sold_on >= cutoff).map((s) => s.cny)
  const q1 = quantile(v, 0.25)
  const q3 = quantile(v, 0.75)
  const m = median(v)
  return {
    n: v.length,
    median: m,
    mean: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null,
    min: v.length ? Math.min(...v) : null,
    max: v.length ? Math.max(...v) : null,
    median90: median(v90),
    n90: v90.length,
    spread: v.length >= 4 && m ? ((q3 ?? 0) - (q1 ?? 0)) / m : null,
  }
}

export function monthlyMedians(salesCny: { cny: number; sold_on: string }[]) {
  const by = new Map<string, number[]>()
  for (const s of salesCny) {
    const k = s.sold_on.slice(0, 7)
    by.set(k, [...(by.get(k) ?? []), s.cny])
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, xs]) => ({ month, median: median(xs)!, n: xs.length }))
}

/** 每个编号最新一条成交（同一天取录入较晚的） */
export function latestBySerial(sales: Sale[]): Map<number, Sale> {
  const out = new Map<number, Sale>()
  for (const s of sales) {
    if (s.serial == null) continue
    const cur = out.get(s.serial)
    if (!cur || s.sold_on > cur.sold_on || (s.sold_on === cur.sold_on && (s.created_at ?? '') >= (cur.created_at ?? ''))) {
      out.set(s.serial, s)
    }
  }
  return out
}

// ---------- 对比分析 ----------

export type Window = 'all' | '365' | '180' | '90'

export function inWindow(sold_on: string, w: Window, todayISO: string): boolean {
  if (w === 'all') return true
  const cutoff = new Date(Date.parse(todayISO) - Number(w) * 86400000).toISOString().slice(0, 10)
  return sold_on >= cutoff
}

export interface Level {
  median: number
  n: number
}

/** 每个卡种的「当前水平」：时间窗内去离群后的中位数；窗内不足 2 笔则用全部数据 */
export function levelsByType(
  types: CardType[],
  sales: Sale[],
  rates: Rates,
  w: Window,
  todayISO: string,
): Map<string, Level & { fallback: boolean }> {
  const out = new Map<string, Level & { fallback: boolean }>()
  const byType = new Map<string, Sale[]>()
  for (const s of sales) byType.set(s.card_type_id, [...(byType.get(s.card_type_id) ?? []), s])
  for (const t of types) {
    const all = byType.get(t.id) ?? []
    let use = all.filter((s) => inWindow(s.sold_on, w, todayISO))
    let fallback = false
    if (use.length < 2 && all.length > use.length) {
      use = all
      fallback = w !== 'all'
    }
    if (!use.length) continue
    const [keep] = splitOutliers(use, (s) => toCny(s, rates))
    const m = median(keep.map((s) => toCny(s, rates)))
    if (m !== null) out.set(t.id, { median: m, n: keep.length, fallback })
  }
  return out
}

export interface RatioCell {
  value: number
  nA: number
  nB: number
}

export interface RatioRow {
  key: string
  label: string
  group: '编号' | '签字' | '系列'
  cells: Map<string, RatioCell> // player -> cell
}

/**
 * 自动生成比值：
 *  - 编号：同系列、同签字状态，相邻两档限编（如 /150 ÷ /275）
 *  - 签字：同系列、同限编，签字 ÷ 无签
 *  - 系列：同限编、同签字状态，不同系列（如 TC ÷ TCU）
 */
export function ratioRows(types: CardType[], levels: Map<string, Level>): RatioRow[] {
  const rows = new Map<string, RatioRow>()
  const add = (key: string, label: string, group: RatioRow['group'], player: string, a: Level, b: Level) => {
    if (!rows.has(key)) rows.set(key, { key, label, group, cells: new Map() })
    rows.get(key)!.cells.set(player, { value: a.median / b.median, nA: a.n, nB: b.n })
  }
  const byPlayer = new Map<string, CardType[]>()
  for (const t of types) if (levels.has(t.id)) byPlayer.set(t.player, [...(byPlayer.get(t.player) ?? []), t])

  for (const [player, ts] of byPlayer) {
    const lv = (t: CardType) => levels.get(t.id)!
    // 编号
    const groups = new Map<string, CardType[]>()
    for (const t of ts) {
      if (t.print_run == null) continue
      const k = `${t.series}|${t.is_auto}`
      groups.set(k, [...(groups.get(k) ?? []), t])
    }
    for (const g of groups.values()) {
      const sorted = g.sort((a, b) => b.print_run! - a.print_run!)
      for (let i = 1; i < sorted.length; i++) {
        const lo = sorted[i - 1] // 编号大的（更多）
        const hi = sorted[i] // 编号小的（更稀缺）
        const sig = hi.is_auto ? ' 签' : ''
        add(`run|${hi.series}|${hi.is_auto}|${hi.print_run}|${lo.print_run}`, `${hi.series}${sig} /${hi.print_run} ÷ /${lo.print_run}`, '编号', player, lv(hi), lv(lo))
      }
    }
    // 签字
    for (const a of ts.filter((t) => t.is_auto)) {
      const b = ts.find((t) => !t.is_auto && t.series === a.series && t.print_run === a.print_run)
      if (b) add(`auto|${a.series}|${a.print_run}`, `${a.series} /${a.print_run ?? '无编号'} 签 ÷ 无签`, '签字', player, lv(a), lv(b))
    }
    // 系列
    const seriesList = [...new Set(ts.map((t) => t.series))].sort()
    for (let i = 0; i < seriesList.length; i++)
      for (let j = i + 1; j < seriesList.length; j++) {
        const [s1, s2] = [seriesList[i], seriesList[j]]
        for (const a of ts.filter((t) => t.series === s1)) {
          const b = ts.find((t) => t.series === s2 && t.print_run === a.print_run && t.is_auto === a.is_auto)
          if (b) {
            const lbl = `${a.print_run ? '/' + a.print_run : '无编号'}${a.is_auto ? ' 签' : ''}: ${s1} ÷ ${s2}`
            add(`series|${s1}|${s2}|${a.print_run}|${a.is_auto}`, lbl, '系列', player, lv(a), lv(b))
          }
        }
      }
  }
  const order = { 编号: 0, 签字: 1, 系列: 2 }
  return [...rows.values()].sort((a, b) => order[a.group] - order[b.group] || a.label.localeCompare(b.label, 'zh'))
}

export function sortTypes(ts: CardType[]): CardType[] {
  return [...ts].sort(
    (a, b) =>
      Number(a.is_auto) - Number(b.is_auto) ||
      (b.print_run ?? 1e9) - (a.print_run ?? 1e9) ||
      a.series.localeCompare(b.series) ||
      typeLabel(a).localeCompare(typeLabel(b)),
  )
}

export function fmtMoney(v: number | null | undefined, c: Currency = 'CNY', digits = 0): string {
  if (v == null || !isFinite(v)) return '–'
  const sign = { CNY: '¥', USD: '$', EUR: '€' }[c]
  return sign + v.toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: digits })
}
