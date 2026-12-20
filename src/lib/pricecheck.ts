import type { CardType, Rates, Sale } from './types'
import { levelsByType, median, quantile, splitOutliers, toCny } from './stats'

export interface Spec {
  player: string
  series: string
  print_run: number | null
  is_auto: boolean
}

const sameSpec = (t: Pick<CardType, 'series' | 'print_run' | 'is_auto'>, s: Pick<Spec, 'series' | 'print_run' | 'is_auto'>) =>
  t.series === s.series && t.print_run === s.print_run && t.is_auto === s.is_auto

export interface Estimate {
  kind: 'direct' | 'derived'
  value: number
  weight: number
  /** 说明这条估算是怎么来的 */
  basis: string
  n: number
}

export interface PeerRow {
  player: string
  median: number
  n: number
  isTarget: boolean
}

export interface PriceCheck {
  type: CardType | undefined
  /** 这个编号自己的成交（新→旧） */
  serialHistory: (Sale & { cny: number })[]
  /** 同型号近期成交（新→旧） */
  recent: (Sale & { cny: number; outlier: boolean })[]
  recentWindow: number | null // 天数；null = 全部
  recentMedian: number | null
  trend: { last30: number; prev: number; change: number } | null
  estimates: Estimate[]
  recommended: number | null
  range: [number, number] | null
  confidence: '高' | '中' | '低' | null
  peers: PeerRow[]
  specialSerial: string | null
}

const DAY = 86400000
const shift = (iso: string, days: number) => new Date(Date.parse(iso) - days * DAY).toISOString().slice(0, 10)

/**
 * 查价：
 *  1. 这个编号有没有成交过
 *  2. 同型号近期成交（近 30 天，不足 3 笔依次放宽到 90 天、180 天、全部）
 *  3. 推荐价 = 加权几何平均：
 *     - 直接估算：同型号近期去离群中位数，权重 = 笔数（最多 10）
 *     - 换算估算：同球员的其他卡种 × 其他球员在这两种卡之间的价格比（中位数），权重减半
 */
export function priceCheck(spec: Spec, serial: number | null, types: CardType[], sales: Sale[], rates: Rates, today: string): PriceCheck {
  const type = types.find((t) => t.player === spec.player && sameSpec(t, spec))
  const ofType = type ? sales.filter((s) => s.card_type_id === type.id) : []
  const withCny = ofType.map((s) => ({ ...s, cny: toCny(s, rates) })).sort((a, b) => b.sold_on.localeCompare(a.sold_on))

  const serialHistory = serial == null ? [] : withCny.filter((s) => s.serial === serial)

  // 近期窗口
  let recentWindow: number | null = null
  let pool = withCny
  for (const w of [30, 90, 180]) {
    const p = withCny.filter((s) => s.sold_on >= shift(today, w))
    if (p.length >= 3) {
      recentWindow = w
      pool = p
      break
    }
  }
  const [keep, drop] = splitOutliers(pool, (s) => s.cny)
  const dropIds = new Set(drop.map((d) => d.id))
  const recent = pool.map((s) => ({ ...s, outlier: dropIds.has(s.id) }))
  const kv = keep.map((s) => s.cny)
  const recentMedian = median(kv)

  // 走势：近 30 天 vs 30–120 天
  const last30 = keep.filter((s) => s.sold_on >= shift(today, 30)).map((s) => s.cny)
  const prevAll = withCny.filter((s) => s.sold_on < shift(today, 30) && s.sold_on >= shift(today, 120)).map((s) => s.cny)
  const m30 = median(last30)
  const mPrev = median(splitOutliers(prevAll, (x) => x)[0])
  const trend = m30 != null && mPrev != null && last30.length >= 2 && prevAll.length >= 2 ? { last30: m30, prev: mPrev, change: m30 / mPrev - 1 } : null

  // 估算
  const estimates: Estimate[] = []
  if (recentMedian != null) {
    estimates.push({
      kind: 'direct',
      value: recentMedian,
      weight: Math.min(kv.length, 10),
      n: kv.length,
      basis: `同型号${recentWindow ? `近 ${recentWindow} 天` : '全部'} ${kv.length} 笔成交的中位数`,
    })
  }

  const levels = levelsByType(types, sales, rates, '180', today)
  const lv = (t: CardType | undefined) => (t ? levels.get(t.id) : undefined)
  const others = [...new Set(types.map((t) => t.player))].filter((p) => p !== spec.player)
  for (const u of types.filter((t) => t.player === spec.player && !sameSpec(t, spec))) {
    const lu = lv(u)
    if (!lu || lu.n < 2) continue
    const ratios: number[] = []
    for (const p of others) {
      const a = lv(types.find((t) => t.player === p && sameSpec(t, spec)))
      const b = lv(types.find((t) => t.player === p && sameSpec(t, u)))
      if (a && b && a.n >= 2 && b.n >= 2) ratios.push(a.median / b.median)
    }
    if (!ratios.length) continue
    const r = median(ratios)!
    const uLabel = `${u.series} ${u.print_run ? '/' + u.print_run : '无编号'}${u.is_auto ? ' 签' : ''}`
    // 跨的维度越多（系列、编号、签字），比值越不可靠
    const dist = Number(u.series !== spec.series) + Number(u.print_run !== spec.print_run) + Number(u.is_auto !== spec.is_auto)
    const distMul = [1, 1, 0.4, 0.15][dist]
    estimates.push({
      kind: 'derived',
      value: lu.median * r,
      weight: 0.5 * distMul * Math.min(lu.n, 10) * (Math.min(ratios.length, 3) / 3),
      n: lu.n,
      basis: `${uLabel} 中位 ¥${Math.round(lu.median).toLocaleString('zh-CN')}（${lu.n} 笔）× 其他 ${ratios.length} 位球员的比值 ${r.toFixed(2)}`,
    })
  }

  // 直接成交够多时，换算估算的总权重封顶：≥5 笔时最多占 1/3，1–4 笔时最多占 2/3
  const direct = estimates.find((e) => e.kind === 'direct')
  if (direct) {
    const derived = estimates.filter((e) => e.kind === 'derived')
    const dSum = derived.reduce((a, e) => a + e.weight, 0)
    const cap = direct.weight * (direct.n >= 5 ? 0.5 : 2)
    if (dSum > cap) for (const e of derived) e.weight *= cap / dSum
  }

  let recommended: number | null = null
  let range: [number, number] | null = null
  let confidence: PriceCheck['confidence'] = null
  const W = estimates.reduce((a, e) => a + e.weight, 0)
  if (W > 0) {
    recommended = Math.exp(estimates.reduce((a, e) => a + e.weight * Math.log(e.value), 0) / W)
    confidence = direct && direct.n >= 5 && recentWindow != null && recentWindow <= 90 ? '高' : direct && direct.n >= 2 ? '中' : '低'
    if (direct && direct.n >= 4) {
      range = [Math.min(quantile(kv, 0.25)!, recommended), Math.max(quantile(kv, 0.75)!, recommended)]
    } else {
      const spread = confidence === '中' ? 0.2 : 0.3
      range = [recommended * (1 - spread), recommended * (1 + spread)]
    }
  }

  // 同型号各球员对比
  const peers: PeerRow[] = []
  for (const t of types.filter((t) => sameSpec(t, spec))) {
    const l = lv(t)
    if (l) peers.push({ player: t.player, median: l.median, n: l.n, isTarget: t.player === spec.player })
  }
  peers.sort((a, b) => b.median - a.median)

  let specialSerial: string | null = null
  if (serial != null && spec.print_run) {
    if (serial === 1) specialSerial = '1 号（首号）'
    else if (serial === spec.print_run) specialSerial = `${serial} 号（尾号）`
  }

  return { type, serialHistory, recent, recentWindow, recentMedian, trend, estimates, recommended, range, confidence, peers, specialSerial }
}

