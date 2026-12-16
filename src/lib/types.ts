export type Currency = 'CNY' | 'USD' | 'EUR'
export const CURRENCIES: Currency[] = ['CNY', 'USD', 'EUR']
export const CURRENCY_LABEL: Record<Currency, string> = { CNY: '人民币', USD: '美元', EUR: '欧元' }
export const CURRENCY_SIGN: Record<Currency, string> = { CNY: '¥', USD: '$', EUR: '€' }

export interface CardType {
  id: string
  player: string
  series: string // TC / TCU / 其他
  print_run: number | null // null = 无编号
  is_auto: boolean
  note: string | null
  created_at?: string
}

export interface Sale {
  id: string
  card_type_id: string
  serial: number | null // null = 序号未知
  price: number // 原币价格
  currency: Currency
  sold_on: string // YYYY-MM-DD
  platform: string | null
  grade: string | null
  note: string | null
  created_at?: string
}

export interface Rates {
  usd_cny: number
  eur_cny: number
  updated_at?: string
}

export const DEFAULT_RATES: Rates = { usd_cny: 6.6934, eur_cny: 7.1872 }

export type NewCardType = Omit<CardType, 'id' | 'created_at'>
export type NewSale = Omit<Sale, 'id' | 'created_at'>

/** 卡种显示名，与原表格写法一致：「TC 150编+Auto」 */
export function typeLabel(t: Pick<CardType, 'series' | 'print_run' | 'is_auto'>): string {
  const run = t.print_run ? `${t.print_run}编` : '无编号'
  return `${t.series} ${run}${t.is_auto ? '+Auto' : ''}`
}

/** 解析原表格里的卡种写法：「TCU 150编+Auto」「TC 275编」「Prizm /99」 */
export function parseTypeLabel(label: string): Pick<CardType, 'series' | 'print_run' | 'is_auto'> | null {
  const s = label.trim()
  if (!s) return null
  const is_auto = /\+\s*auto|签/i.test(s)
  const body = s.replace(/\+\s*auto/i, '').replace(/签字?/, '').trim()
  const m = body.match(/^(.*?)\s*(?:\/\s*(\d+)|(\d+)\s*编)\s*$/)
  if (m) {
    const series = (m[1] || '').trim() || 'TC'
    const run = Number(m[2] ?? m[3])
    return { series, print_run: run > 0 ? run : null, is_auto }
  }
  return { series: body || 'TC', print_run: null, is_auto }
}

export function typeKey(player: string, t: Pick<CardType, 'series' | 'print_run' | 'is_auto'>): string {
  return `${player.trim()}|${t.series.trim()}|${t.print_run ?? ''}|${t.is_auto ? 1 : 0}`
}
