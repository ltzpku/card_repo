import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useData } from '../data'
import { usePlayers } from '../components/pickers'
import { Badge, Card, Empty, Segmented, cx } from '../components/ui'
import type { Window } from '../lib/stats'
import { fmtMoney, fromCny, levelsByType, ratioRows, sortTypes } from '../lib/stats'
import type { Currency } from '../lib/types'
import { typeLabel } from '../lib/types'

const COLORS = ['#6366f1', '#f97316', '#10b981', '#0ea5e9', '#e11d48', '#a855f7', '#eab308', '#64748b']

export default function Compare() {
  const { types, sales, rates, today } = useData()
  const players = usePlayers()
  const [win, setWin] = useState<Window>('180')
  const [cur, setCur] = useState<Currency>('USD')
  const [off, setOff] = useState<string[]>([])
  const shownPlayers = players.filter((p) => !off.includes(p))

  const levels = useMemo(() => levelsByType(types, sales, rates, win, today), [types, sales, rates, win, today])
  const labels = useMemo(() => {
    const seen = new Map<string, (typeof types)[number]>()
    for (const t of sortTypes(types)) if (levels.has(t.id) && !seen.has(typeLabel(t))) seen.set(typeLabel(t), t)
    return [...seen.keys()]
  }, [types, levels])
  const cell = (p: string, label: string) => {
    const t = types.find((x) => x.player === p && typeLabel(x) === label)
    return t ? levels.get(t.id) : undefined
  }
  const rows = useMemo(() => ratioRows(types.filter((t) => shownPlayers.includes(t.player)), levels), [types, levels, shownPlayers])
  const chartData = labels.map((l) => {
    const o: Record<string, string | number> = { label: l }
    for (const p of shownPlayers) {
      const c = cell(p, l)
      if (c) o[p] = Math.round(fromCny(c.median, cur, rates))
    }
    return o
  })

  if (!types.length) return <Empty>还没有数据</Empty>

  return (
    <div className="space-y-4">
      <Card>
        <div className="space-y-2">
          <Segmented
            value={win}
            onChange={setWin}
            options={[
              { value: '90', label: '近90天' },
              { value: '180', label: '近半年' },
              { value: '365', label: '近一年' },
              { value: 'all', label: '全部' },
            ]}
          />
          <Segmented
            value={cur}
            onChange={setCur}
            options={[
              { value: 'CNY', label: '人民币' },
              { value: 'USD', label: '美元' },
              { value: 'EUR', label: '欧元' },
            ]}
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {players.map((p, i) => (
              <button
                key={p}
                onClick={() => setOff((o) => (o.includes(p) ? o.filter((x) => x !== p) : [...o, p]))}
                className={cx('rounded-full px-3 py-1 text-xs font-medium ring-1', off.includes(p) ? 'text-slate-400 ring-slate-200 dark:ring-slate-700' : 'text-white ring-transparent')}
                style={off.includes(p) ? undefined : { background: COLORS[i % COLORS.length] }}
              >
                {p}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">每格是该时间段内去掉离群值后的中位成交价；时间段内不足 2 笔时用全部数据（标 *）。</p>
        </div>
      </Card>

      <Card title="中位成交价">
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-max text-sm">
            <thead>
              <tr className="text-xs text-slate-500">
                <th className="sticky left-0 bg-white py-1 pr-3 text-left font-medium dark:bg-slate-900">卡种</th>
                {shownPlayers.map((p) => (
                  <th key={p} className="px-2 py-1 text-right font-medium">
                    {p}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {labels.map((l) => (
                <tr key={l} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="sticky left-0 whitespace-nowrap bg-white py-1.5 pr-3 font-medium dark:bg-slate-900">{l}</td>
                  {shownPlayers.map((p) => {
                    const c = cell(p, l)
                    return (
                      <td key={p} className="whitespace-nowrap px-2 py-1.5 text-right">
                        {c ? (
                          <>
                            {fmtMoney(fromCny(c.median, cur, rates), cur)}
                            <span className="ml-1 text-[10px] text-slate-400">
                              {c.n}
                              {c.fallback ? '*' : ''}
                            </span>
                          </>
                        ) : (
                          <span className="text-slate-300">–</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="柱状图">
        <div className="h-72 w-full">
          <ResponsiveContainer>
            <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-30} textAnchor="end" height={60} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={56} tickFormatter={(v: number) => fmtMoney(v, cur)} />
              <Tooltip formatter={(v) => fmtMoney(Number(v), cur)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {shownPlayers.map((p) => (
                <Bar key={p} isAnimationActive={false} dataKey={p} fill={COLORS[players.indexOf(p) % COLORS.length]} radius={[3, 3, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title="比值" right={<span className="text-xs text-slate-500">? = 任一边少于 3 笔</span>}>
        {rows.length === 0 ? (
          <Empty>数据还不够算比值</Empty>
        ) : (
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="text-xs text-slate-500">
                  <th className="sticky left-0 bg-white py-1 pr-3 text-left font-medium dark:bg-slate-900">比值</th>
                  {shownPlayers.map((p) => (
                    <th key={p} className="px-2 py-1 text-right font-medium">
                      {p}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {rows.map((r, i) => (
                  <tr key={r.key} className={cx('border-t', i > 0 && rows[i - 1].group !== r.group ? 'border-slate-300 dark:border-slate-600' : 'border-slate-100 dark:border-slate-800')}>
                    <td className="sticky left-0 whitespace-nowrap bg-white py-1.5 pr-3 dark:bg-slate-900">
                      <Badge tone={r.group === '编号' ? 'indigo' : r.group === '签字' ? 'green' : 'amber'}>{r.group}</Badge> {r.label}
                    </td>
                    {shownPlayers.map((p) => {
                      const c = r.cells.get(p)
                      const weak = c && Math.min(c.nA, c.nB) < 3
                      return (
                        <td key={p} className={cx('px-2 py-1.5 text-right', weak && 'text-slate-400')}>
                          {c ? `${c.value.toFixed(1)}×${weak ? '?' : ''}` : <span className="text-slate-300">–</span>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">
          编号：同系列相邻两档限编的价格比（例如 /150 ÷ /275）。签字：同编号签字 ÷ 无签。系列：同编号不同系列（例如 TC ÷ TCU）。拿一个球员的比值和其他球员比，偏高或偏低的地方就是可能被高估或低估的档位。
        </p>
      </Card>
    </div>
  )
}
