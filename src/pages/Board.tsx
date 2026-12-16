import { useMemo, useState } from 'react'
import { useData } from '../data'
import { SelectionBar, useSelectedType } from '../components/pickers'
import { Badge, Card, Empty, Input, Segmented, Stat } from '../components/ui'
import { fmtMoney, fromCny, latestBySerial, splitOutliers, summarize, toCny } from '../lib/stats'
import { CURRENCY_SIGN, typeLabel } from '../lib/types'

export default function Board() {
  const { sales, rates, today, types } = useData()
  const type = useSelectedType()
  const [onlyFilled, setOnlyFilled] = useState<'filled' | 'all'>('filled')
  const [find, setFind] = useState('')

  const list = useMemo(() => (type ? sales.filter((s) => s.card_type_id === type.id).sort((a, b) => b.sold_on.localeCompare(a.sold_on)) : []), [sales, type])
  const withCny = useMemo(() => list.map((s) => ({ ...s, cny: toCny(s, rates) })), [list, rates])
  const [, outliers] = useMemo(() => splitOutliers(withCny, (s) => s.cny), [withCny])
  const outIds = new Set(outliers.map((o) => o.id))
  const sum = useMemo(() => summarize(withCny, today), [withCny, today])
  const latest = useMemo(() => latestBySerial(list), [list])
  const unknownSerial = list.filter((s) => s.serial == null).length

  if (!types.length) return <Empty>还没有数据。先去「录入」或在「设置」里导入。</Empty>
  if (!type) return null

  const three = (v: number | null) =>
    v == null ? '–' : `${fmtMoney(fromCny(v, 'EUR', rates), 'EUR')} · ${fmtMoney(fromCny(v, 'USD', rates), 'USD')}`
  const stability = sum.spread == null ? null : sum.spread < 0.25 ? ['稳定', 'green'] : sum.spread < 0.5 ? ['一般', 'amber'] : ['波动大', 'red']

  const serials = type.print_run ? Array.from({ length: type.print_run }, (_, i) => i + 1) : []
  const findNum = Number(find)
  const shown = find ? serials.filter((n) => n === findNum) : onlyFilled === 'filled' ? serials.filter((n) => latest.has(n)) : serials

  return (
    <div className="space-y-4">
      <SelectionBar />
      <Card
        title={`${type.player} · ${typeLabel(type)}`}
        right={stability && <Badge tone={stability[1] as 'green' | 'amber' | 'red'}>{stability[0]}</Badge>}
      >
        {sum.n === 0 ? (
          <Empty>这个卡种还没有成交记录</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="成交笔数" value={sum.n} sub={unknownSerial ? `其中 ${unknownSerial} 笔序号未知` : undefined} />
            <Stat label="中位数" value={fmtMoney(sum.median)} sub={three(sum.median)} />
            <Stat label="近 90 天中位数" value={fmtMoney(sum.median90)} sub={`${sum.n90} 笔`} />
            <Stat label="均价" value={fmtMoney(sum.mean)} sub={three(sum.mean)} />
            <Stat label="最高" value={fmtMoney(sum.max)} sub={three(sum.max)} />
            <Stat label="最低" value={fmtMoney(sum.min)} sub={three(sum.min)} />
          </div>
        )}
        {sum.spread != null && (
          <p className="mt-3 text-xs text-slate-500">
            稳定度按「四分位差 ÷ 中位数」算：{sum.spread.toFixed(2)}（&lt;0.25 稳定，&gt;0.5 波动大）
          </p>
        )}
      </Card>

      {type.print_run && (
        <Card
          title="按编号"
          right={
            <div className="w-40">
              <Segmented
                value={onlyFilled}
                onChange={setOnlyFilled}
                options={[
                  { value: 'filled', label: '有成交' },
                  { value: 'all', label: '全部' },
                ]}
              />
            </div>
          }
        >
          <Input inputMode="numeric" value={find} onChange={(e) => setFind(e.target.value.replace(/\D/g, ''))} placeholder={`查编号 1–${type.print_run}`} className="mb-3" />
          {shown.length === 0 ? (
            <Empty>{find ? `${find}/${type.print_run} 还没有成交记录` : '还没有带编号的成交'}</Empty>
          ) : (
            <ul className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              {shown.map((n) => {
                const s = latest.get(n)
                const count = list.filter((x) => x.serial === n).length
                return (
                  <li key={n} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm dark:border-slate-800">
                    <span className="font-medium tabular-nums text-slate-700 dark:text-slate-300">
                      {n}/{type.print_run} {count > 1 && <Badge tone="indigo">{count} 次</Badge>}
                    </span>
                    {s ? (
                      <span className="tabular-nums">
                        <span className="mr-2 text-xs text-slate-500">{s.sold_on}</span>
                        {fmtMoney(toCny(s, rates))}
                      </span>
                    ) : (
                      <span className="text-slate-400">–</span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      )}

      <Card title="全部成交">
        {list.length === 0 ? (
          <Empty>暂无</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {withCny.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-600 dark:text-slate-400">
                  {s.sold_on} {s.serial ? `#${s.serial}` : ''} {s.platform && <Badge>{s.platform}</Badge>}{' '}
                  {outIds.has(s.id) && <Badge tone="amber">偏离较大</Badge>}
                </span>
                <span className="tabular-nums">
                  {s.currency !== 'CNY' && (
                    <span className="mr-2 text-xs text-slate-500">
                      {CURRENCY_SIGN[s.currency]}
                      {s.price}
                    </span>
                  )}
                  <span className="font-semibold">{fmtMoney(s.cny)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
