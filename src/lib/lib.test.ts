import { describe, expect, it } from 'vitest'
import { parseDateShorthand } from './date'
import { median, ratioRows, levelsByType, latestBySerial, splitOutliers } from './stats'
import { parseTypeLabel, typeLabel } from './types'
import type { CardType, Sale } from './types'
import { parseCsv, rowsFromSheetCsv } from './csv'

const today = new Date(2026, 11, 16) // 2026-12-16

describe('日期简写', () => {
  const cases: [string, string | null][] = [
    ['1128', '2026-11-28'],
    ['11.28', '2026-11-28'],
    ['11/28', '2026-11-28'],
    ['11-28', '2026-11-28'],
    ['11月28日', '2026-11-28'],
    ['11.3', '2026-11-03'],
    ['113', '2026-01-13'],
    ['5', '2026-12-05'],
    ['20', '2026-11-20'], // 本月 20 日还没到 → 上个月
    ['12.20', '2025-12-20'], // 今年 12/20 还没到 → 去年
    ['261128', '2026-11-28'],
    ['20261128', '2026-11-28'],
    ['2025.3.4', '2025-03-04'],
    ['25-12-30', '2025-12-30'],
    ['2026-11-28', '2026-11-28'],
    ['2.30', null],
    ['abc', null],
    ['', null],
    ['12345', null],
  ]
  for (const [inp, out] of cases) it(`${inp || '(空)'} → ${out}`, () => expect(parseDateShorthand(inp, today)).toBe(out))
})

describe('卡种名解析', () => {
  it('TC 150编+Auto', () => expect(parseTypeLabel('TC 150编+Auto')).toEqual({ series: 'TC', print_run: 150, is_auto: true }))
  it('TCU 275编', () => expect(parseTypeLabel('TCU 275编')).toEqual({ series: 'TCU', print_run: 275, is_auto: false }))
  it('Prizm /99', () => expect(parseTypeLabel('Prizm /99')).toEqual({ series: 'Prizm', print_run: 99, is_auto: false }))
  it('Base 无编号', () => expect(parseTypeLabel('Base')).toEqual({ series: 'Base', print_run: null, is_auto: false }))
  it('往返一致', () => expect(typeLabel(parseTypeLabel('TCU 50编+Auto')!)).toBe('TCU 50编+Auto'))
})

describe('统计', () => {
  it('中位数', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(median([])).toBeNull()
  })
  it('去离群', () => {
    const [keep, drop] = splitOutliers([100, 110, 90, 1000], (x) => x)
    expect(drop).toEqual([1000])
    expect(keep).toHaveLength(3)
  })
  it('每个编号取最新一条', () => {
    const s = (serial: number, sold_on: string, price: number): Sale => ({
      id: sold_on + price, card_type_id: 't', serial, price, currency: 'CNY', sold_on, platform: null, grade: null, note: null,
    })
    const m = latestBySerial([s(147, '2026-09-20', 294), s(147, '2026-10-23', 230), s(3, '2026-11-29', 153)])
    expect(m.get(147)!.price).toBe(230)
    expect(m.size).toBe(2)
  })
  it('比值：编号、签字、系列', () => {
    const t = (id: string, series: string, print_run: number, is_auto = false): CardType => ({ id, player: 'P', series, print_run, is_auto, note: null })
    const types = [t('a', 'TC', 275), t('b', 'TC', 150), t('c', 'TC', 150, true), t('d', 'TCU', 275)]
    const sale = (card_type_id: string, price: number): Sale => ({
      id: card_type_id + price, card_type_id, serial: null, price, currency: 'CNY', sold_on: '2026-11-01', platform: null, grade: null, note: null,
    })
    const sales = [sale('a', 100), sale('a', 100), sale('b', 200), sale('b', 200), sale('c', 1200), sale('c', 1200), sale('d', 50), sale('d', 50)]
    const lv = levelsByType(types, sales, { usd_cny: 7, eur_cny: 8 }, 'all', '2026-12-16')
    const rows = ratioRows(types, lv)
    const get = (label: string) => rows.find((r) => r.label === label)?.cells.get('P')?.value
    expect(get('TC /150 ÷ /275')).toBe(2)
    expect(get('TC /150 签 ÷ 无签')).toBe(6)
    expect(get('/275: TC ÷ TCU')).toBe(2)
  })
})

describe('CSV 导入', () => {
  it('解析带引号的 CSV', () => {
    expect(parseCsv('a,b\n"x, y","1,200"\n')).toEqual([['a', 'b'], ['x, y', '1,200']])
  })
  it('表格导出的「录入」页（含留空同上一行）', () => {
    const csv = [
      '球员,卡种,编号,价格,货币,日期（直接输入）,识别日期,平台/来源,品相/评级,备注,对应,折合人民币,,,_球员,_卡种,_货币',
      'CMB,TCU 150编+Auto,91,963.00,人民币,20261018,2026-10-18,,,,91/150,¥963.00,,,CMB,TCU 150编+Auto,人民币',
      ',,51,"1,000.00",,1107,2026-11-07,eBay,,,↑,¥635.00,,,CMB,TCU 150编+Auto,人民币',
      '贝利,TCU 275编,272,11.50,美元,1208,2026-12-08,,,,272/275,¥76.97,,,贝利,TCU 275编,美元',
    ].join('\n')
    const { rows, errors } = rowsFromSheetCsv(csv, today)
    expect(errors).toEqual([])
    expect(rows).toHaveLength(3)
    expect(rows[1]).toMatchObject({ player: 'CMB', series: 'TCU', print_run: 150, is_auto: true, serial: 51, price: 1000, currency: 'CNY', sold_on: '2026-11-07', platform: 'eBay' })
    expect(rows[2]).toMatchObject({ player: '贝利', currency: 'USD', price: 11.5 })
  })
  it('App 自己导出的格式', () => {
    const csv = 'player,series,print_run,is_auto,serial,price,currency,sold_on,platform,grade,note\nCMB,TC,50,true,1,3100,CNY,2026-12-13,,,\n'
    const { rows } = rowsFromSheetCsv(csv, today)
    expect(rows[0]).toMatchObject({ player: 'CMB', series: 'TC', print_run: 50, is_auto: true, serial: 1, price: 3100, sold_on: '2026-12-13' })
  })
})
