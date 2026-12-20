import { useMemo } from 'react'
import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, Legend } from 'recharts'
import { useData } from '../data'
import { SelectionBar, useSelectedType } from '../components/pickers'
import { Card, Empty } from '../components/ui'
import { fmtMoney, monthlyMedians, toCny } from '../lib/stats'
import { typeLabel } from '../lib/types'

const DAY = 86400000

export default function Trend() {
  const { sales, rates, types } = useData()
  const type = useSelectedType()

  const pts = useMemo(
    () =>
      type
        ? sales
            .filter((s) => s.card_type_id === type.id)
            .map((s) => ({ x: Date.parse(s.sold_on), y: toCny(s, rates), date: s.sold_on, serial: s.serial }))
            .sort((a, b) => a.x - b.x)
        : [],
    [sales, type, rates],
  )
  const months = useMemo(() => monthlyMedians(pts.map((p) => ({ cny: p.y, sold_on: p.date }))), [pts])
  const line = months.map((m) => ({ x: Date.parse(m.month + '-15'), y: m.median, date: m.month, serial: null }))

  if (!types.length) return <Empty>还没有数据</Empty>
  if (!type) return null

  const first = months[0]
  const lastM = months[months.length - 1]
  const headline =
    months.length >= 2 ? `月中位数 ${first.month} ${fmtMoney(first.median)} → ${lastM.month} ${fmtMoney(lastM.median)}（${lastM.median >= first.median ? '+' : ''}${(((lastM.median - first.median) / first.median) * 100).toFixed(0)}%）` : '数据还不够画走势'

  const domain: [number, number] = pts.length ? [pts[0].x - 5 * DAY, pts[pts.length - 1].x + 5 * DAY] : [0, 1]

  return (
    <div className="space-y-4">
      <SelectionBar />
      <Card title={`${type.player} · ${typeLabel(type)}`}>
        <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">{headline}</p>
        {pts.length === 0 ? (
          <Empty>还没有成交记录</Empty>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#dbe8f5" vertical={false} />
                <XAxis
                  dataKey="x"
                  type="number"
                  domain={domain}
                  scale="time"
                  tickFormatter={(v: number) => {
                    const d = new Date(v)
                    return d.getMonth() === 0 ? `${d.getFullYear()}年1月` : `${d.getMonth() + 1}月`
                  }}
                  tick={{ fontSize: 12, fill: '#6682a1' }}
                  minTickGap={24}
                />
                <YAxis dataKey="y" type="number" tickFormatter={(v: number) => '¥' + (v >= 10000 ? (v / 10000).toFixed(1) + '万' : v.toFixed(0))} tick={{ fontSize: 12, fill: '#6682a1' }} width={56} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ payload }) => {
                    const p = payload?.[0]?.payload as { date: string; y: number; serial: number | null } | undefined
                    if (!p) return null
                    return (
                      <div className="rounded-2xl bg-white px-3 py-2 text-xs shadow-card ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
                        <div className="font-medium">{p.date}{p.serial ? ` · #${p.serial}` : ''}</div>
                        <div>{fmtMoney(p.y)}</div>
                      </div>
                    )
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Scatter isAnimationActive={false} name="每笔成交" data={pts} fill="#3a92ee" fillOpacity={0.55} />
                <Scatter isAnimationActive={false} name="月中位数" data={line} fill="#1d61c0" line={{ stroke: '#1d61c0', strokeWidth: 2.5 }} lineType="joint" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {months.length > 0 && (
        <Card title="按月">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-1 font-medium">月份</th>
                <th className="py-1 text-right font-medium">中位数</th>
                <th className="py-1 text-right font-medium">笔数</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...months].reverse().map((m) => (
                <tr key={m.month} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-1.5">{m.month}</td>
                  <td className="py-1.5 text-right">{fmtMoney(m.median)}</td>
                  <td className="py-1.5 text-right text-slate-500">{m.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
