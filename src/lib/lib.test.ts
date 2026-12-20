import { describe, expect, it } from 'vitest'
import { parseDateShorthand } from './date'
import { median, ratioRows, levelsByType, latestBySerial, splitOutliers } from './stats'
import { parseTypeLabel, typeLabel } from './types'
import type { CardType, Sale } from './types'
import { parseCsv, rowsFromSheetCsv } from './csv'
import { makeObs, tierOf, tierRatioTable, type TierMap } from './ratios'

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

import { priceCheck } from './pricecheck'

describe('查价', () => {
  const T = (id: string, player: string, series: string, print_run: number, is_auto = false): CardType => ({ id, player, series, print_run, is_auto, note: null })
  const S = (card_type_id: string, price: number, sold_on: string, serial: number | null = null): Sale => ({
    id: card_type_id + price + sold_on + serial, card_type_id, serial, price, currency: 'CNY', sold_on, platform: null, grade: null, note: null,
  })
  const rates = { usd_cny: 7, eur_cny: 8 }
  // 参照球员 A、B：签字 /150 ≈ 6× 无签 /150；目标球员 C 只有无签 /150 数据
  const types = [T('a1', 'A', 'TCU', 150), T('a2', 'A', 'TCU', 150, true), T('b1', 'B', 'TCU', 150), T('b2', 'B', 'TCU', 150, true), T('c1', 'C', 'TCU', 150), T('c2', 'C', 'TCU', 150, true)]
  const sales = [
    S('a1', 100, '2026-11-01'), S('a1', 100, '2026-11-20'), S('a2', 600, '2026-11-05'), S('a2', 600, '2026-11-25'),
    S('b1', 200, '2026-11-01'), S('b1', 200, '2026-11-20'), S('b2', 1200, '2026-11-05'), S('b2', 1200, '2026-11-25'),
    S('c1', 150, '2026-11-02'), S('c1', 150, '2026-11-22'), S('c1', 150, '2026-12-01'),
    S('c2', 1000, '2026-12-10', 91), S('c2', 800, '2026-09-10', 91),
  ]
  const spec = { player: 'C', series: 'TCU', print_run: 150, is_auto: true }
  const r = priceCheck(spec, 91, types, sales, rates, '2026-12-16')
  it('找到这个编号的历史成交（新→旧）', () => {
    expect(r.serialHistory.map((s) => s.price)).toEqual([1000, 800])
  })
  it('换算估算：C 无签 150 × 比值 6 = 900', () => {
    const d = r.estimates.find((e) => e.kind === 'derived')!
    expect(d.value).toBeCloseTo(900)
  })
  it('推荐价介于直接估算和换算估算之间', () => {
    expect(r.recommended!).toBeGreaterThan(800)
    expect(r.recommended!).toBeLessThan(1000)
  })
  it('同型号各球员对比', () => {
    expect(r.peers.map((p) => p.player)).toEqual(['B', 'C', 'A'])
  })
  it('没有这个卡种的记录时，也能靠换算给出推荐价', () => {
    const r2 = priceCheck(spec, null, types.filter((t) => t.id !== 'c2'), sales.filter((s) => s.card_type_id !== 'c2'), rates, '2026-12-16')
    expect(r2.type).toBeUndefined()
    expect(r2.recommended).toBeCloseTo(900)
    expect(r2.confidence).toBe('低')
  })
  it('首号、尾号提示', () => {
    expect(priceCheck(spec, 1, types, sales, rates, '2026-12-16').specialSerial).toContain('首号')
    expect(priceCheck(spec, 150, types, sales, rates, '2026-12-16').specialSerial).toContain('尾号')
  })
})

describe('分档比例', () => {
  const T = (id: string, player: string, is_auto: boolean): CardType => ({ id, player, series: 'TC', print_run: 150, is_auto, note: null })
  const rates = { usd_cny: 7, eur_cny: 8 }
  // 一档 X、Y：签字 ≈ 3× 无签；三档 P、Q：签字 ≈ 6× 无签。价格整体还在下跌（每月 -10%）
  const players: [string, number, number][] = [['X', 5000, 3], ['Y', 8000, 3], ['P', 100, 6], ['Q', 150, 6]]
  const types: CardType[] = players.flatMap(([p]) => [T(p + '0', p, false), T(p + '1', p, true)])
  const sales: Sale[] = []
  players.forEach(([p, base, k]) => {
    for (let m = 0; m < 6; m++) {
      const d = `2026-${String(6 + m).padStart(2, '0')}-1${m % 3}`
      const lvl = base * Math.pow(0.9, m)
      const jitter = 1 + ((m % 3) - 1) * 0.05
      sales.push({ id: `${p}0${m}`, card_type_id: p + '0', serial: null, price: lvl * jitter, currency: 'CNY', sold_on: d, platform: null, grade: null, note: null })
      if (m % 2 === 1) sales.push({ id: `${p}1${m}`, card_type_id: p + '1', serial: null, price: lvl * k / jitter, currency: 'CNY', sold_on: d, platform: null, grade: null, note: null })
    }
  })
  const tiers: TierMap = { X: 1, Y: 1, P: 3, Q: 3 }
  const obs = makeObs(types, sales, rates, '2026-12-16')
  it('分档比例：一档约 3×，三档约 6×，判断为「分档看」', () => {
    const step = tierRatioTable(obs, tiers).find((s) => s.group === '签字')!
    expect(step.tiers[1]!.r).toBeGreaterThan(2.6)
    expect(step.tiers[1]!.r).toBeLessThan(3.5)
    expect(step.tiers[3]!.r).toBeGreaterThan(5.2)
    expect(step.tiers[3]!.r).toBeLessThan(7)
    expect(step.verdict).toBe('分档看')
  })
  it('查价时优先用同档球员的比例', () => {
    // Y 的签字卡没有记录：应按一档 X 的 3× 换算，而不是全体平均
    const t2 = types.filter((t) => t.id !== 'Y1')
    const s2 = sales.filter((s) => s.card_type_id !== 'Y1')
    const r = priceCheck({ player: 'Y', series: 'TC', print_run: 150, is_auto: true }, null, t2, s2, rates, '2026-12-16', tiers)
    const d = r.estimates.find((e) => e.kind === 'derived')!
    expect(d.basis).toContain('同档')
    const lvlY = levelsByType(t2, s2, rates, '180', '2026-12-16').get('Y0')!.median
    expect(d.value / lvlY).toBeGreaterThan(2.6)
    expect(d.value / lvlY).toBeLessThan(3.5)
  })
  it('没设置分档时用默认分档', () => {
    expect(tierOf('Cooper Flagg', {})).toBe(1)
    expect(tierOf('CMB', {})).toBe(3)
    expect(tierOf('CMB', { CMB: 2 })).toBe(2)
    expect(tierOf('某新人', {})).toBeNull()
  })
})
