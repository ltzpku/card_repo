import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { NeedSqlError, loadLocalTiers, saveLocalTiers, type DataStore } from './store'
import type { TierMap } from './ratios'
import type { CardType, Rates, Sale } from './types'
import { DEFAULT_RATES } from './types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

const num = (v: unknown) => (v == null ? null : Number(v))

function saleFromRow(r: Record<string, unknown>): Sale {
  return { ...(r as unknown as Sale), price: Number(r.price), serial: num(r.serial) }
}

export function createCloudStore(sb: SupabaseClient): DataStore {
  return {
    mode: 'cloud',
    async listCardTypes() {
      return check(await sb.from('card_types').select('*').order('created_at')) as CardType[]
    },
    async addCardType(t) {
      return check(await sb.from('card_types').insert(t).select().single()) as CardType
    },
    async updateCardType(id, patch) {
      check(await sb.from('card_types').update(patch).eq('id', id))
    },
    async deleteCardType(id) {
      const res = await sb.from('card_types').delete().eq('id', id)
      if (res.error?.code === '23503') throw new Error('这个卡种下还有成交记录，先删记录')
      check(res)
    },
    async listSales() {
      // Supabase 每次最多返回 1000 行，分页取完
      const out: Sale[] = []
      for (let from = 0; ; from += 1000) {
        const rows = check(await sb.from('sales').select('*').order('sold_on').range(from, from + 999)) as Record<string, unknown>[]
        out.push(...rows.map(saleFromRow))
        if (rows.length < 1000) break
      }
      return out
    },
    async addSales(rows) {
      if (!rows.length) return []
      return (check(await sb.from('sales').insert(rows).select()) as Record<string, unknown>[]).map(saleFromRow)
    },
    async updateSale(id, patch) {
      check(await sb.from('sales').update(patch).eq('id', id))
    },
    async deleteSale(id) {
      check(await sb.from('sales').delete().eq('id', id))
    },
    async getRates() {
      const r = check(await sb.from('settings').select('*').maybeSingle()) as Record<string, unknown> | null
      return r ? { usd_cny: Number(r.usd_cny), eur_cny: Number(r.eur_cny), updated_at: r.updated_at as string } : DEFAULT_RATES
    },
    async setRates(r: Rates) {
      const { data } = await sb.auth.getUser()
      check(await sb.from('settings').upsert({ user_id: data.user?.id, usd_cny: r.usd_cny, eur_cny: r.eur_cny, updated_at: new Date().toISOString() }))
    },
    async getTiers() {
      const r = check(await sb.from('settings').select('*').maybeSingle()) as Record<string, unknown> | null
      // 还没加 player_tiers 字段时，先用本机存的
      if (!r || !('player_tiers' in r)) return loadLocalTiers()
      return { ...loadLocalTiers(), ...((r.player_tiers as TierMap | null) ?? {}) }
    },
    async setTiers(m: TierMap) {
      saveLocalTiers(m)
      const { data } = await sb.auth.getUser()
      const res = await sb.from('settings').upsert({ user_id: data.user?.id, player_tiers: m })
      if (res.error && /player_tiers/.test(res.error.message)) throw new NeedSqlError(res.error.message)
      check(res)
    },
  }
}
