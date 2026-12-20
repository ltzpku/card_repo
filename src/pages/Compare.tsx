import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useData } from '../data'
import { usePlayers } from '../components/pickers'
import { Card, Empty, Segmented, cx } from '../components/ui'
import TierRatios from '../components/TierRatios'
import type { Window } from '../lib/stats'
import { fmtMoney, fromCny, levelsByType, sortTypes } from '../lib/stats'
import type { Currency } from '../lib/types'
import { typeLabel } from '../lib/types'

const COLORS = ['#2477dd', '#f59e0b', '#14b8a6', '#7cc4fa', '#f43f5e', '#8b5cf6', '#eab308', '#6682a1']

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
              <CartesianGrid stroke="#dbe8f5" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6682a1' }} interval={0} angle={-30} textAnchor="end" height={60} />
              <YAxis tick={{ fontSize: 11, fill: '#6682a1' }} width={56} tickFormatter={(v: number) => fmtMoney(v, cur)} />
              <Tooltip formatter={(v) => fmtMoney(Number(v), cur)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {shownPlayers.map((p) => (
                <Bar key={p} isAnimationActive={false} dataKey={p} fill={COLORS[players.indexOf(p) % COLORS.length]} radius={[6, 6, 0, 0]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <TierRatios />
    </div>
  )
}
