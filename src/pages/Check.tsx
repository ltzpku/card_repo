import { useEffect, useMemo, useState } from 'react'
import { useData } from '../data'
import { usePlayers } from '../components/pickers'
import { Badge, Card, Empty, Field, Input, Segmented, Select, Stat, cx } from '../components/ui'
import { priceCheck } from '../lib/pricecheck'
import { fmtMoney, fromCny } from '../lib/stats'
import { CURRENCY_SIGN } from '../lib/types'
import { TIER_LABEL } from '../lib/ratios'

const KEY = 'ct.check.v1'
interface Q {
  player: string
  series: string
  run: string // '' = 无编号
  auto: '0' | '1'
  serial: string
}

function loadQ(): Partial<Q> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Q>
  } catch {
    return {}
  }
}

export default function Check() {
  const { types, sales, rates, today, sel, tiers } = useData()
  const players = usePlayers()
  const seriesList = useMemo(() => [...new Set(types.map((t) => t.series))].sort(), [types])
  const runList = useMemo(() => [...new Set(types.map((t) => t.print_run))].sort((a, b) => (b ?? 1e9) - (a ?? 1e9)), [types])

  const fromSel = types.find((t) => t.id === sel.typeId)
  const saved = useMemo(loadQ, [])
  const [q, setQ] = useState<Q>({
    player: saved.player ?? fromSel?.player ?? players[0] ?? '',
    series: saved.series ?? fromSel?.series ?? seriesList[0] ?? 'TC',
    run: saved.run ?? (fromSel?.print_run != null ? String(fromSel.print_run) : String(runList[0] ?? '')),
    auto: saved.auto ?? (fromSel?.is_auto ? '1' : '0'),
    serial: '',
  })
  const set = (patch: Partial<Q>) => setQ((x) => ({ ...x, ...patch }))
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...q, serial: undefined }))
    } catch {
      /* 忽略 */
    }
  }, [q])

  const player = players.includes(q.player) ? q.player : players[0] ?? ''
  const printRun = q.run ? Number(q.run) : null
  const serial = q.serial ? Number(q.serial) : null
  const serialBad = serial != null && printRun != null && (serial < 1 || serial > printRun)
  const spec = { player, series: q.series, print_run: printRun, is_auto: q.auto === '1' }
  const r = useMemo(() => priceCheck(spec, serialBad ? null : serial, types, sales, rates, today, tiers), [player, q.series, printRun, q.auto, serial, serialBad, types, sales, rates, today, tiers]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!types.length) return <Empty>还没有数据。先去「录入」或在「设置」里导入。</Empty>

  const label = `${player}${r.tier ? `（${TIER_LABEL[r.tier]}）` : ''} · ${q.series} ${printRun ? printRun + '编' : '无编号'}${q.auto === '1' ? '+Auto' : ''}`
  const other = (v: number) => `${fmtMoney(fromCny(v, 'EUR', rates), 'EUR')} · ${fmtMoney(fromCny(v, 'USD', rates), 'USD')}`
  const W = r.estimates.reduce((a, e) => a + e.weight, 0)

  return (
    <div className="space-y-4">
      <Card title="查一张卡">
        <div className="space-y-3">
          <Field label="球员">
            <Select value={player} onChange={(e) => set({ player: e.target.value })}>
              {players.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </Select>
          </Field>
          <Field label="系列" group>
            <Segmented value={q.series} onChange={(v) => set({ series: v })} options={seriesList.map((s) => ({ value: s, label: s }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="限编">
              <Select value={q.run} onChange={(e) => set({ run: e.target.value })}>
                {runList.map((n) => (
                  <option key={n ?? 'none'} value={n ?? ''}>
                    {n ? `/${n}` : '无编号'}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="签字" group>
              <Segmented
                value={q.auto}
                onChange={(v) => set({ auto: v })}
                options={[
                  { value: '0', label: '无签' },
                  { value: '1', label: '签字' },
                ]}
              />
            </Field>
          </div>
          <Field label="这张卡的编号" hint={printRun ? '可留空，只看这个型号的价格' : '这个型号没有编号'} error={serialBad ? `超出 1–${printRun}` : undefined}>
            <Input inputMode="numeric" value={q.serial} disabled={!printRun} onChange={(e) => set({ serial: e.target.value.replace(/\D/g, '') })} placeholder={printRun ? `1–${printRun}` : '–'} />
          </Field>
        </div>
      </Card>

      <Card title={label} right={r.confidence && <Badge tone={r.confidence === '高' ? 'green' : r.confidence === '中' ? 'amber' : 'red'}>可信度 {r.confidence}</Badge>}>
        {r.recommended == null ? (
          <Empty>
            这个型号还没有成交，同球员的其他卡种也没法换算。
            <br />
            多录几笔这个球员的成交就能估了。
          </Empty>
        ) : (
          <>
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-400 via-indigo-500 to-indigo-600 px-5 py-4 text-white shadow-float">
              <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/15" aria-hidden />
              <div className="pointer-events-none absolute -bottom-12 right-10 h-24 w-24 rounded-full bg-white/10" aria-hidden />
              <div className="text-xs font-medium text-indigo-50/90">推荐价</div>
              <div className="text-[34px] font-bold leading-tight tabular-nums">{fmtMoney(r.recommended)}</div>
              <div className="text-sm tabular-nums text-indigo-50/90">{other(r.recommended)}</div>
              {r.range && (
                <div className="mt-2 inline-block rounded-full bg-white/20 px-3 py-1 text-xs">
                  合理区间 <span className="tabular-nums">{fmtMoney(r.range[0])} – {fmtMoney(r.range[1])}</span>
                </div>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {r.trend && (
                <Badge tone={r.trend.change >= 0.05 ? 'green' : r.trend.change <= -0.05 ? 'red' : 'slate'}>
                  近 30 天 {r.trend.change >= 0 ? '↑' : '↓'} {Math.abs(r.trend.change * 100).toFixed(0)}%（{fmtMoney(r.trend.prev)} → {fmtMoney(r.trend.last30)}）
                </Badge>
              )}
              {r.specialSerial && <Badge tone="indigo">{r.specialSerial}，通常有溢价</Badge>}
              {!r.type && <Badge tone="amber">这个型号还没有成交，推荐价全靠换算</Badge>}
            </div>
          </>
        )}
      </Card>

      {serial != null && !serialBad && printRun && (
        <Card title={`${serial}/${printRun} 的成交记录`}>
          {r.serialHistory.length === 0 ? (
            <Empty>这个编号还没有成交记录</Empty>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {r.serialHistory.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-slate-600 dark:text-slate-400">
                    {s.sold_on} {s.platform && <Badge>{s.platform}</Badge>}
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
      )}

      {r.type && (
        <Card title={`同型号近期成交${r.recentWindow ? `（近 ${r.recentWindow} 天）` : '（全部）'}`}>
          {r.recent.length === 0 ? (
            <Empty>暂无</Empty>
          ) : (
            <>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <Stat label="中位数" value={fmtMoney(r.recentMedian)} sub={`${r.recent.filter((s) => !s.outlier).length} 笔`} />
                <Stat label="最近一笔" value={fmtMoney(r.recent[0].cny)} sub={r.recent[0].sold_on} />
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {r.recent.slice(0, 12).map((s) => (
                  <li key={s.id} className={cx('flex items-center justify-between py-2 text-sm', s.serial === serial && 'bg-indigo-50/60 dark:bg-indigo-950/30')}>
                    <span className="text-slate-600 dark:text-slate-400">
                      {s.sold_on} {s.serial ? `#${s.serial}` : ''} {s.outlier && <Badge tone="amber">偏离较大，未计入</Badge>}
                    </span>
                    <span className="font-semibold tabular-nums">{fmtMoney(s.cny)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      {r.estimates.length > 0 && (
        <Card title="推荐价是怎么算的">
          <ul className="space-y-2">
            {r.estimates.map((e, i) => (
              <li key={i} className="flex items-start justify-between gap-3 text-sm">
                <span className="text-slate-600 dark:text-slate-400">
                  <Badge tone={e.kind === 'direct' ? 'green' : 'indigo'}>{e.kind === 'direct' ? '直接' : '换算'}</Badge> {e.basis}
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="font-semibold">{fmtMoney(e.value)}</span>
                  <span className="block text-xs text-slate-500">占 {((e.weight / W) * 100).toFixed(0)}%</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">
            「直接」用这个型号自己的成交；「换算」用同球员其他卡种的价格，乘以同档球员在这两种卡之间的价格比例（同档没有这组数据时用相邻档，再没有用全体，权重依次降低）。比例越不稳定、跨的维度（系列、编号、签字）越多，权重越低；同型号成交够多时，换算部分最多占三分之一。各档比例见「对比」页。
          </p>
        </Card>
      )}

      {r.peers.length > 0 && (
        <Card title="同型号各球员对比" right={<span className="text-xs text-slate-500">近半年中位数</span>}>
          <ul className="space-y-2">
            {r.peers.map((p) => {
              const max = r.peers[0].median
              const target = r.peers.find((x) => x.isTarget)
              return (
                <li key={p.player} className="text-sm">
                  <div className="mb-1 flex justify-between">
                    <span className={cx(p.isTarget && 'font-semibold text-indigo-700 dark:text-indigo-300')}>
                      {p.player}
                      {p.tier && <span className="ml-1 text-xs font-normal text-slate-400">{TIER_LABEL[p.tier]}</span>}
                    </span>
                    <span className="tabular-nums">
                      {fmtMoney(p.median)}
                      <span className="ml-1 text-xs text-slate-400">{p.n} 笔</span>
                      {target && !p.isTarget && <span className="ml-2 text-xs text-slate-500">{(p.median / target.median).toFixed(1)}×</span>}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className={cx('h-2 rounded-full', p.isTarget ? 'bg-indigo-500' : 'bg-slate-400')} style={{ width: `${Math.max(2, (p.median / max) * 100)}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}
    </div>
  )
}
