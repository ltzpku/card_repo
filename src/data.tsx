import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { DataStore } from './lib/store'
import { importRows as doImport } from './lib/store'
import type { ImportRow } from './lib/csv'
import type { CardType, NewCardType, NewSale, Rates, Sale } from './lib/types'
import { DEFAULT_RATES } from './lib/types'
import { todayISO } from './lib/date'
import type { TierMap } from './lib/ratios'

interface Ctx {
  store: DataStore
  types: CardType[]
  sales: Sale[]
  rates: Rates
  tiers: TierMap
  loading: boolean
  error: string | null
  today: string
  reload(silent?: boolean): Promise<void>
  addSale(s: NewSale): Promise<Sale>
  updateSale(id: string, patch: Partial<NewSale>): Promise<void>
  deleteSale(id: string): Promise<void>
  addType(t: NewCardType): Promise<CardType>
  updateType(id: string, patch: Partial<NewCardType>): Promise<void>
  deleteType(id: string): Promise<void>
  saveRates(r: Rates): Promise<void>
  saveTiers(m: TierMap): Promise<void>
  importRows(rows: ImportRow[]): Promise<number>
  // 看板 / 走势共用的选择
  sel: { player: string; typeId: string }
  setSel(s: { player: string; typeId: string }): void
}

const DataCtx = createContext<Ctx | null>(null)

export function useData(): Ctx {
  const c = useContext(DataCtx)
  if (!c) throw new Error('DataProvider missing')
  return c
}

const SEL_KEY = 'ct.sel.v1'

export function DataProvider({ store, children }: { store: DataStore; children: ReactNode }) {
  const [types, setTypes] = useState<CardType[]>([])
  const [sales, setSales] = useState<Sale[]>([])
  const [rates, setRatesState] = useState<Rates>(DEFAULT_RATES)
  const [tiers, setTiersState] = useState<TierMap>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sel, setSelState] = useState<{ player: string; typeId: string }>(() => {
    try {
      return JSON.parse(localStorage.getItem(SEL_KEY) || '') as { player: string; typeId: string }
    } catch {
      return { player: '', typeId: '' }
    }
  })
  const setSel = useCallback((s: { player: string; typeId: string }) => {
    setSelState(s)
    try {
      localStorage.setItem(SEL_KEY, JSON.stringify(s))
    } catch {
      /* 忽略 */
    }
  }, [])

  const reload = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError(null)
    try {
      const [t, s, r, tm] = await Promise.all([store.listCardTypes(), store.listSales(), store.getRates(), store.getTiers().catch(() => ({}))])
      setTiersState(tm)
      setTypes(t)
      setSales(s)
      setRatesState(r)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [store])

  useEffect(() => {
    void reload()
  }, [reload])

  const value = useMemo<Ctx>(
    () => ({
      store,
      types,
      sales,
      rates,
      tiers,
      loading,
      error,
      today: todayISO(),
      reload,
      sel,
      setSel,
      async addSale(s) {
        const [row] = await store.addSales([s])
        setSales((xs) => [...xs, row])
        return row
      },
      async updateSale(id, patch) {
        await store.updateSale(id, patch)
        setSales((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)))
      },
      async deleteSale(id) {
        await store.deleteSale(id)
        setSales((xs) => xs.filter((x) => x.id !== id))
      },
      async addType(t) {
        const row = await store.addCardType(t)
        setTypes((xs) => [...xs, row])
        return row
      },
      async updateType(id, patch) {
        await store.updateCardType(id, patch)
        setTypes((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)))
      },
      async deleteType(id) {
        await store.deleteCardType(id)
        setTypes((xs) => xs.filter((x) => x.id !== id))
      },
      async saveRates(r) {
        await store.setRates(r)
        setRatesState({ ...r, updated_at: new Date().toISOString() })
      },
      async saveTiers(m) {
        setTiersState(m)
        await store.setTiers(m)
      },
      async importRows(rows) {
        const n = await doImport(store, rows, types)
        await reload(true)
        return n
      },
    }),
    [store, types, sales, rates, tiers, loading, error, reload, sel, setSel],
  )

  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}
