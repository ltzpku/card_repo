import type { CardType, NewCardType, NewSale, Rates, Sale } from './types'
import { DEFAULT_RATES, typeKey } from './types'
import type { ImportRow } from './csv'
import type { TierMap } from './ratios'

export interface DataStore {
  mode: 'local' | 'cloud'
  listCardTypes(): Promise<CardType[]>
  addCardType(t: NewCardType): Promise<CardType>
  updateCardType(id: string, patch: Partial<NewCardType>): Promise<void>
  deleteCardType(id: string): Promise<void>
  listSales(): Promise<Sale[]>
  addSales(s: NewSale[]): Promise<Sale[]>
  updateSale(id: string, patch: Partial<NewSale>): Promise<void>
  deleteSale(id: string): Promise<void>
  getRates(): Promise<Rates>
  setRates(r: Rates): Promise<void>
  getTiers(): Promise<TierMap>
  /** 云端缺字段时会存到本机并抛出 NeedSqlError */
  setTiers(m: TierMap): Promise<void>
}

export class NeedSqlError extends Error {}

export const TIERS_LS = 'ct.tiers.v1'
export function loadLocalTiers(): TierMap {
  return load<TierMap>(TIERS_LS, {})
}
export function saveLocalTiers(m: TierMap) {
  save(TIERS_LS, m)
}

/** 导入：缺的卡种先建，再批量写成交。返回新增条数。 */
export async function importRows(store: DataStore, rows: ImportRow[], existing: CardType[]): Promise<number> {
  const byKey = new Map(existing.map((t) => [typeKey(t.player, t), t]))
  for (const r of rows) {
    const k = typeKey(r.player, r)
    if (!byKey.has(k)) {
      const t = await store.addCardType({ player: r.player, series: r.series, print_run: r.print_run, is_auto: r.is_auto, note: null })
      byKey.set(k, t)
    }
  }
  const sales: NewSale[] = rows.map((r) => ({
    card_type_id: byKey.get(typeKey(r.player, r))!.id,
    serial: r.serial,
    price: r.price,
    currency: r.currency,
    sold_on: r.sold_on,
    platform: r.platform,
    grade: r.grade,
    note: r.note,
  }))
  let n = 0
  for (let i = 0; i < sales.length; i += 500) n += (await store.addSales(sales.slice(i, i + 500))).length
  return n
}

// ---------------- 本地模式：数据存在浏览器 localStorage ----------------

const LS = { types: 'ct.types.v1', sales: 'ct.sales.v1', rates: 'ct.rates.v1' }

function load<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : d
  } catch {
    return d
  }
}
function save(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch (e) {
    throw new Error('浏览器存储已满或被禁用：' + (e as Error).message)
  }
}
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))
const now = () => new Date().toISOString()

export function createLocalStore(): DataStore {
  return {
    mode: 'local',
    async listCardTypes() {
      return load<CardType[]>(LS.types, [])
    },
    async addCardType(t) {
      const all = load<CardType[]>(LS.types, [])
      if (all.some((x) => typeKey(x.player, x) === typeKey(t.player, t))) throw new Error('这个卡种已经有了')
      const row: CardType = { ...t, id: uid(), created_at: now() }
      save(LS.types, [...all, row])
      return row
    },
    async updateCardType(id, patch) {
      save(LS.types, load<CardType[]>(LS.types, []).map((t) => (t.id === id ? { ...t, ...patch } : t)))
    },
    async deleteCardType(id) {
      if (load<Sale[]>(LS.sales, []).some((s) => s.card_type_id === id)) throw new Error('这个卡种下还有成交记录，先删记录')
      save(LS.types, load<CardType[]>(LS.types, []).filter((t) => t.id !== id))
    },
    async listSales() {
      return load<Sale[]>(LS.sales, [])
    },
    async addSales(rows) {
      const created = rows.map((s) => ({ ...s, id: uid(), created_at: now() }))
      save(LS.sales, [...load<Sale[]>(LS.sales, []), ...created])
      return created
    },
    async updateSale(id, patch) {
      save(LS.sales, load<Sale[]>(LS.sales, []).map((s) => (s.id === id ? { ...s, ...patch } : s)))
    },
    async deleteSale(id) {
      save(LS.sales, load<Sale[]>(LS.sales, []).filter((s) => s.id !== id))
    },
    async getRates() {
      return load<Rates>(LS.rates, DEFAULT_RATES)
    },
    async setRates(r) {
      save(LS.rates, { ...r, updated_at: now() })
    },
    async getTiers() {
      return loadLocalTiers()
    },
    async setTiers(m) {
      saveLocalTiers(m)
    },
  }
}
