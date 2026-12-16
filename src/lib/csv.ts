import { parseDateShorthand } from './date'
import type { CardType, Currency, Sale } from './types'
import { parseTypeLabel } from './types'

export interface ImportRow {
  player: string
  series: string
  print_run: number | null
  is_auto: boolean
  serial: number | null
  price: number
  currency: Currency
  sold_on: string
  platform: string | null
  grade: string | null
  note: string | null
}

/** 简单的 RFC4180 CSV 解析（支持引号、逗号、换行） */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"'
          i++
        } else q = false
      } else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

const CUR: Record<string, Currency> = { 人民币: 'CNY', CNY: 'CNY', RMB: 'CNY', '¥': 'CNY', 美元: 'USD', USD: 'USD', $: 'USD', 欧元: 'EUR', EUR: 'EUR', '€': 'EUR' }

function num(v: string | undefined): number | null {
  if (v == null) return null
  const t = v.replace(/[,\s¥$€]/g, '').replace(/^'/, '')
  if (t === '') return null
  const n = Number(t)
  return isFinite(n) ? n : null
}

function clean(v: string | undefined): string {
  return (v ?? '').trim().replace(/^'/, '')
}

/** 支持两种格式：原 Claude 表格「录入」页导出的 CSV，或本 App 导出的 CSV */
export function rowsFromSheetCsv(text: string, today: Date = new Date()): { rows: ImportRow[]; errors: string[] } {
  const grid = parseCsv(text)
  const errors: string[] = []
  const rows: ImportRow[] = []
  if (!grid.length) return { rows, errors: ['文件是空的'] }
  const head = grid[0].map((h) => h.trim())
  const idx = (...names: string[]) => {
    for (const n of names) {
      const i = head.findIndex((h) => h === n)
      if (i >= 0) return i
    }
    return -1
  }

  if (idx('player') >= 0 && idx('sold_on') >= 0) {
    const c = Object.fromEntries(['player', 'series', 'print_run', 'is_auto', 'serial', 'price', 'currency', 'sold_on', 'platform', 'grade', 'note'].map((k) => [k, idx(k)]))
    grid.slice(1).forEach((r, i) => {
      const price = num(r[c.price])
      const sold_on = clean(r[c.sold_on])
      if (!clean(r[c.player]) || price == null || !/^\d{4}-\d{2}-\d{2}$/.test(sold_on)) {
        errors.push(`第 ${i + 2} 行：缺少球员、价格或日期`)
        return
      }
      rows.push({
        player: clean(r[c.player]),
        series: clean(r[c.series]) || 'TC',
        print_run: num(r[c.print_run]),
        is_auto: /^(true|1|yes|是)$/i.test(clean(r[c.is_auto])),
        serial: num(r[c.serial]),
        price,
        currency: CUR[clean(r[c.currency]).toUpperCase()] ?? CUR[clean(r[c.currency])] ?? 'CNY',
        sold_on,
        platform: clean(r[c.platform]) || null,
        grade: clean(r[c.grade]) || null,
        note: clean(r[c.note]) || null,
      })
    })
    return { rows, errors }
  }

  const cPlayer = idx('_球员') >= 0 ? idx('_球员') : idx('球员')
  const cPlayerRaw = idx('球员')
  const cType = idx('_卡种') >= 0 ? idx('_卡种') : idx('卡种')
  const cTypeRaw = idx('卡种')
  const cCur = idx('_货币') >= 0 ? idx('_货币') : idx('货币')
  const cCurRaw = idx('货币')
  const cSerial = idx('编号')
  const cPrice = idx('价格')
  const cDateIso = idx('识别日期')
  const cDateRaw = head.findIndex((h) => h.startsWith('日期'))
  const cPlat = head.findIndex((h) => h.startsWith('平台'))
  const cGrade = head.findIndex((h) => h.startsWith('品相'))
  const cNote = idx('备注')
  if (cPlayerRaw < 0 || cTypeRaw < 0 || cPrice < 0) return { rows, errors: ['没找到「球员」「卡种」「价格」列，请导出「录入」页'] }

  let lastPlayer = ''
  let lastType = ''
  let lastCur = '人民币'
  grid.slice(1).forEach((r, i) => {
    const line = i + 2
    const pickFirst = (a: number, b: number) => clean(r[a]) || clean(r[b])
    const player = pickFirst(cPlayer, cPlayerRaw) || lastPlayer
    const typeStr = pickFirst(cType, cTypeRaw) || lastType
    const curStr = pickFirst(cCur, cCurRaw) || lastCur
    if (clean(r[cPlayerRaw])) lastPlayer = clean(r[cPlayerRaw])
    if (clean(r[cTypeRaw])) lastType = clean(r[cTypeRaw])
    if (cCurRaw >= 0 && clean(r[cCurRaw])) lastCur = clean(r[cCurRaw])
    const price = num(r[cPrice])
    if (price == null) return // 空行或未填价格，跳过
    const t = parseTypeLabel(typeStr)
    if (!player || !t) {
      errors.push(`第 ${line} 行：缺少球员或卡种`)
      return
    }
    let sold_on: string | null = null
    const iso = cDateIso >= 0 ? clean(r[cDateIso]) : ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) sold_on = iso
    else if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(iso)) sold_on = parseDateShorthand(iso, today)
    if (!sold_on && cDateRaw >= 0) sold_on = parseDateShorthand(clean(r[cDateRaw]), today)
    if (!sold_on) {
      errors.push(`第 ${line} 行：日期认不出`)
      return
    }
    rows.push({
      player,
      ...t,
      serial: cSerial >= 0 ? num(r[cSerial]) : null,
      price,
      currency: CUR[curStr] ?? CUR[curStr.toUpperCase()] ?? 'CNY',
      sold_on,
      platform: cPlat >= 0 ? clean(r[cPlat]) || null : null,
      grade: cGrade >= 0 ? clean(r[cGrade]) || null : null,
      note: cNote >= 0 ? clean(r[cNote]) || null : null,
    })
  })
  return { rows, errors }
}

function q(v: unknown): string {
  const s = v == null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(types: CardType[], sales: Sale[]): string {
  const byId = new Map(types.map((t) => [t.id, t]))
  const head = ['player', 'series', 'print_run', 'is_auto', 'serial', 'price', 'currency', 'sold_on', 'platform', 'grade', 'note']
  const lines = [head.join(',')]
  for (const s of [...sales].sort((a, b) => a.sold_on.localeCompare(b.sold_on))) {
    const t = byId.get(s.card_type_id)
    if (!t) continue
    lines.push([t.player, t.series, t.print_run, t.is_auto, s.serial, s.price, s.currency, s.sold_on, s.platform, s.grade, s.note].map(q).join(','))
  }
  return '﻿' + lines.join('\n') + '\n'
}
