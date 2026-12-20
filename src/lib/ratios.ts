import type { CardType, Rates, Sale } from './types'
import { toCny } from './stats'

// ---------------- 球员分档 ----------------

export type Tier = 1 | 2 | 3
export type TierMap = Record<string, Tier>
export const TIERS: Tier[] = [1, 2, 3]
export const TIER_LABEL: Record<Tier, string> = { 1: '一档', 2: '二档', 3: '三档' }
export const TIER_HINT: Record<Tier, string> = {
  1: '詹姆斯、库里、大热新秀',
  2: '其他一线球星',
  3: '其他球员（普通新秀等）',
}

/** 没手动设置时的默认分档 */
export const DEFAULT_TIERS: TierMap = {
  'Cooper Flagg': 1,
  Flagg: 1,
  'LeBron James': 1,
  詹姆斯: 1,
  'Stephen Curry': 1,
  库里: 1,
  'Dylan Harper': 2,
  'VJ Edgecombe': 2,
  贝利: 3,
  'Ace Bailey': 3,
  CMB: 3,
}

export function tierOf(player: string, m: TierMap): Tier | null {
  return m[player] ?? DEFAULT_TIERS[player] ?? null
}

// ---------------- 卡种规格 ----------------

export type SpecLike = Pick<CardType, 'series' | 'print_run' | 'is_auto'>
export const specKey = (t: SpecLike) => `${t.series}|${t.print_run ?? ''}|${t.is_auto ? 1 : 0}`
export function specFromKey(k: string): SpecLike {
  const [series, run, auto] = k.split('|')
  return { series, print_run: run ? Number(run) : null, is_auto: auto === '1' }
}
export const specShort = (t: SpecLike) => `${t.series} ${t.print_run ? '/' + t.print_run : '无编号'}${t.is_auto ? ' 签' : ''}`

// ---------------- 模型 ----------------
//
// log(价格) = 球员在这段时间的价格水平 + 卡种系数
//
// 同一个球员同一段时间里不同卡种的价差，才是卡种之间的比例；
// 价格水平吸收「一档、三档」这种价格尺度和新秀价格的涨跌（每 45 天一段，相邻段平滑相连），
// 所以拿不同时间、不同球员的成交也能比。越新的成交权重越大（半衰期 180 天）。
// 分档拟合时用全体球员的结果做先验：同档数据多就听同档的，少就向全体靠拢。

const HALF_LIFE = 180
const TAU = 0.35
const BUCKET_DAYS = 45
const STEP_SD = 0.25 // 同档比例可以偏离全体多少（对数尺度，约 ±40%）

export interface Obs {
  player: string
  spec: string
  t: number // 距今月数（负数）
  y: number // log 人民币价格
  w: number
}

export function makeObs(types: CardType[], sales: Sale[], rates: Rates, today: string): Obs[] {
  const byId = new Map(types.map((t) => [t.id, t]))
  const T = Date.parse(today)
  const out: Obs[] = []
  for (const s of sales) {
    const ty = byId.get(s.card_type_id)
    const v = toCny(s, rates)
    if (!ty || !(v > 0)) continue
    const age = Math.max(0, (T - Date.parse(s.sold_on)) / 86400000)
    out.push({ player: ty.player, spec: specKey(ty), t: -age / 30.4, y: Math.log(v), w: Math.pow(0.5, age / HALF_LIFE) })
  }
  return out
}

export interface Fit {
  specs: string[]
  idx: Map<string, number>
  beta: number[]
  cov: number[][]
  sigma: number
  n: number
}

/** 对称正定矩阵求逆（Cholesky） */
function invSPD(A: number[][]): number[][] | null {
  const n = A.length
  const L = A.map(() => new Array<number>(n).fill(0))
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = A[i][j]
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]
      if (i === j) {
        if (s <= 0) return null
        L[i][i] = Math.sqrt(s)
      } else L[i][j] = s / L[j][j]
    }
  // L⁻¹
  const Li = L.map(() => new Array<number>(n).fill(0))
  for (let i = 0; i < n; i++) {
    Li[i][i] = 1 / L[i][i]
    for (let j = 0; j < i; j++) {
      let s = 0
      for (let k = j; k < i; k++) s -= L[i][k] * Li[k][j]
      Li[i][j] = s / L[i][i]
    }
  }
  // A⁻¹ = L⁻ᵀ L⁻¹
  const out = L.map(() => new Array<number>(n).fill(0))
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = 0
      for (let k = i; k < n; k++) s += Li[k][i] * Li[k][j]
      out[i][j] = out[j][i] = s
    }
  return out
}

export function fitEffects(obs: Obs[], prior?: Fit | null): Fit | null {
  if (!obs.length) return null
  const count = new Map<string, number>()
  for (const o of obs) count.set(o.spec, (count.get(o.spec) ?? 0) + 1)
  const specs = [...new Set([...count.keys(), ...(prior?.specs ?? [])])]
  // 时间：每个球员每 45 天一个价格水平，相邻两段用平滑约束连起来（相邻段 ±25%）
  const bucket = (o: Obs) => Math.floor((-o.t * 30.4) / BUCKET_DAYS)
  const lvKey = (o: Obs) => `${o.player}#${bucket(o)}`
  const lvKeys = [...new Set(obs.map(lvKey))]
  const L = lvKeys.length
  const S = specs.length
  const D = L + S
  const lIdx = new Map(lvKeys.map((k, i) => [k, i]))
  const sIdx = new Map(specs.map((s, i) => [s, L + i]))

  const pen = new Array<number>(D).fill(1e-6)
  const mu = new Array<number>(D).fill(0)
  const links: [number, number, number][] = []
  const byPlayer = new Map<string, number[]>()
  for (const k of lvKeys) {
    const [p, b] = k.split('#')
    byPlayer.set(p, [...(byPlayer.get(p) ?? []), Number(b)])
  }
  for (const [p, bs] of byPlayer) {
    bs.sort((x, y) => x - y)
    for (let i = 1; i < bs.length; i++) {
      const gap = bs[i] - bs[i - 1]
      links.push([lIdx.get(`${p}#${bs[i - 1]}`)!, lIdx.get(`${p}#${bs[i]}`)!, 1 / (STEP_SD * STEP_SD * gap)])
    }
  }
  if (!prior) {
    const base = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0]
    for (const s of specs) pen[sIdx.get(s)!] = s === base ? 1e6 : 1e-4
  } else {
    for (const s of specs) {
      const j = sIdx.get(s)!
      const pi = prior.idx.get(s)
      const v = pi == null ? Infinity : prior.cov[pi][pi]
      if (pi != null && v < 4) {
        pen[j] = 1 / (v + TAU * TAU)
        mu[j] = prior.beta[pi]
      } else pen[j] = 1e-4
    }
  }

  let sigma = prior?.sigma ?? 0.35
  let keep = obs.map(() => true)
  let beta = new Array<number>(D).fill(0)
  let cov: number[][] | null = null
  for (let it = 0; it < 4; it++) {
    const A = Array.from({ length: D }, () => new Array<number>(D).fill(0))
    const b = new Array<number>(D).fill(0)
    const s2 = sigma * sigma
    obs.forEach((o, k) => {
      if (!keep[k]) return
      const cols: [number, number][] = [
        [lIdx.get(lvKey(o))!, 1],
        [sIdx.get(o.spec)!, 1],
      ]
      for (const [i, xi] of cols) {
        b[i] += (o.w * xi * o.y) / s2
        for (const [j, xj] of cols) A[i][j] += (o.w * xi * xj) / s2
      }
    })
    for (let i = 0; i < D; i++) {
      A[i][i] += pen[i]
      b[i] += pen[i] * mu[i]
    }
    for (const [i, j, q] of links) {
      A[i][i] += q
      A[j][j] += q
      A[i][j] -= q
      A[j][i] -= q
    }
    cov = invSPD(A)
    if (!cov) return null
    beta = cov.map((row) => row.reduce((a, v, j) => a + v * b[j], 0))
    const res = obs.map((o) => o.y - beta[lIdx.get(lvKey(o))!] - beta[sIdx.get(o.spec)!])
    const kept = res.filter((_, k) => keep[k]).map(Math.abs).sort((a, b) => a - b)
    const mad = kept.length ? kept[Math.floor(kept.length / 2)] * 1.4826 : 0.35
    const scale = Math.max(mad, 0.15)
    keep = res.map((r) => Math.abs(r) < 2.5 * scale)
    let sw = 0
    let sr = 0
    res.forEach((r, k) => {
      if (keep[k]) {
        sw += obs[k].w
        sr += obs[k].w * r * r
      }
    })
    sigma = Math.max(0.12, Math.sqrt(sr / Math.max(sw, 1e-9)))
  }
  const idx = new Map(specs.map((s, i) => [s, i]))
  return {
    specs,
    idx,
    beta: specs.map((s) => beta[sIdx.get(s)!]),
    cov: specs.map((a) => specs.map((b) => cov![sIdx.get(a)!][sIdx.get(b)!])),
    sigma,
    n: keep.filter(Boolean).length,
  }
}

export interface Ratio {
  r: number
  /** 对数标准误，约等于相对误差 */
  se: number
}

export function ratioOf(fit: Fit | null, a: string, b: string): Ratio | null {
  if (!fit) return null
  const i = fit.idx.get(a)
  const j = fit.idx.get(b)
  if (i == null || j == null) return null
  const v = fit.cov[i][i] + fit.cov[j][j] - 2 * fit.cov[i][j]
  if (!(v >= 0) || v > 1) return null
  return { r: Math.exp(fit.beta[i] - fit.beta[j]), se: Math.sqrt(v) }
}

/** 两种卡都有成交的球员 */
export function playersWithBoth(obs: Obs[], a: string, b: string, minN = 1): string[] {
  const n = new Map<string, number>()
  for (const o of obs) n.set(`${o.player}|${o.spec}`, (n.get(`${o.player}|${o.spec}`) ?? 0) + 1)
  const players = [...new Set(obs.map((o) => o.player))]
  return players.filter((p) => (n.get(`${p}|${a}`) ?? 0) >= minN && (n.get(`${p}|${b}`) ?? 0) >= minN)
}

// ---------------- 分档比例表 ----------------

export type Stability = '稳定' | '一般' | '不稳定' | '单人' | '样本少'

export interface TierCell {
  r: number
  se: number
  players: string[]
  stability: Stability
}

export interface RatioStep {
  key: string
  group: '编号' | '签字' | '系列'
  label: string
  a: string
  b: string
  tiers: Partial<Record<Tier, TierCell>>
  all: Ratio | null
  /** weak = 这个球员两种卡里有一种不到 3 笔，不参与稳定性判断 */
  perPlayer: { player: string; tier: Tier | null; r: number; se: number; nA: number; nB: number; weak: boolean }[]
  verdict: '各档通用' | '分档看' | '待验证' | '数据少'
}

function stabilityOf(rs: number[]): Stability {
  if (rs.length === 0) return '样本少'
  if (rs.length < 2) return '单人'
  const spread = Math.max(...rs) / Math.min(...rs)
  return spread <= 1.5 ? '稳定' : spread <= 2.2 ? '一般' : '不稳定'
}

/** 列出所有「只差一个维度」的卡种对 */
export function ratioSteps(specKeys: string[]): { key: string; group: RatioStep['group']; label: string; a: string; b: string }[] {
  const specs = specKeys.map((k) => ({ k, ...specFromKey(k) }))
  const out: { key: string; group: RatioStep['group']; label: string; a: string; b: string }[] = []
  // 编号：同系列同签字，相邻两档
  const g = new Map<string, typeof specs>()
  for (const s of specs) if (s.print_run != null) g.set(`${s.series}|${s.is_auto}`, [...(g.get(`${s.series}|${s.is_auto}`) ?? []), s])
  for (const arr of g.values()) {
    arr.sort((x, y) => y.print_run! - x.print_run!)
    for (let i = 1; i < arr.length; i++) {
      const lo = arr[i - 1]
      const hi = arr[i]
      out.push({ key: `run|${hi.k}|${lo.k}`, group: '编号', label: `${hi.series}${hi.is_auto ? ' 签' : ''} /${hi.print_run} ÷ /${lo.print_run}`, a: hi.k, b: lo.k })
    }
  }
  // 签字
  for (const s of specs.filter((x) => x.is_auto)) {
    const b = specs.find((x) => !x.is_auto && x.series === s.series && x.print_run === s.print_run)
    if (b) out.push({ key: `auto|${s.k}`, group: '签字', label: `${s.series} /${s.print_run ?? '无编号'} 签 ÷ 无签`, a: s.k, b: b.k })
  }
  // 系列
  const series = [...new Set(specs.map((s) => s.series))].sort()
  for (let i = 0; i < series.length; i++)
    for (let j = i + 1; j < series.length; j++)
      for (const s of specs.filter((x) => x.series === series[j])) {
        const b = specs.find((x) => x.series === series[i] && x.print_run === s.print_run && x.is_auto === s.is_auto)
        if (b) out.push({ key: `series|${s.k}|${b.k}`, group: '系列', label: `${s.print_run ? '/' + s.print_run : '无编号'}${s.is_auto ? ' 签' : ''}：${series[j]} ÷ ${series[i]}`, a: s.k, b: b.k })
      }
  const order = { 编号: 0, 签字: 1, 系列: 2 }
  return out.sort((x, y) => order[x.group] - order[y.group] || x.label.localeCompare(y.label, 'zh'))
}

export function tierRatioTable(obs: Obs[], tiers: TierMap): RatioStep[] {
  const pooled = fitEffects(obs)
  const players = [...new Set(obs.map((o) => o.player))]
  const tierFits = new Map<Tier, Fit | null>()
  for (const t of TIERS) {
    const ps = players.filter((p) => tierOf(p, tiers) === t)
    if (ps.length) tierFits.set(t, fitEffects(obs.filter((o) => ps.includes(o.player)), pooled))
  }
  const playerFits = new Map(players.map((p) => [p, fitEffects(obs.filter((o) => o.player === p))]))

  return ratioSteps([...new Set(obs.map((o) => o.spec))]).map((st) => {
    const both = playersWithBoth(obs, st.a, st.b)
    const perPlayer = both
      .map((p) => {
        const r = ratioOf(playerFits.get(p) ?? null, st.a, st.b)
        const nA = obs.filter((o) => o.player === p && o.spec === st.a).length
        const nB = obs.filter((o) => o.player === p && o.spec === st.b).length
        return r ? { player: p, tier: tierOf(p, tiers), ...r, nA, nB, weak: Math.min(nA, nB) < 3 } : null
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
    const cells: Partial<Record<Tier, TierCell>> = {}
    for (const t of TIERS) {
      const ps = perPlayer.filter((x) => x.tier === t)
      if (!ps.length) continue
      const r = ratioOf(tierFits.get(t) ?? null, st.a, st.b)
      if (r) cells[t] = { ...r, players: ps.map((x) => x.player), stability: stabilityOf(ps.filter((x) => !x.weak).map((x) => x.r)) }
    }
    const tv = Object.values(cells)
      .filter((c) => c.stability !== '样本少')
      .map((c) => c.r)
    const verdict: RatioStep['verdict'] =
      perPlayer.filter((x) => !x.weak).length < 2 ? '数据少' : tv.length < 2 ? '待验证' : Math.max(...tv) / Math.min(...tv) > 1.5 ? '分档看' : '各档通用'
    return { ...st, tiers: cells, all: perPlayer.length ? ratioOf(pooled, st.a, st.b) : null, perPlayer, verdict }
  })
}
