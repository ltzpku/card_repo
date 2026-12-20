import { Fragment, useMemo, useState } from 'react'
import { useData } from '../data'
import { Card, Empty, cx } from './ui'
import { TIERS, TIER_LABEL, makeObs, tierRatioTable, type Stability } from '../lib/ratios'

const DOT: Record<Stability, string> = {
  稳定: 'bg-emerald-500',
  一般: 'bg-amber-400',
  不稳定: 'bg-rose-500',
  单人: 'bg-slate-300 dark:bg-slate-600',
  样本少: 'bg-slate-200 dark:bg-slate-700',
}

const VERDICT_COLOR = { 各档通用: 'text-emerald-600', 分档看: 'text-amber-600', 待验证: 'text-slate-400', 数据少: 'text-slate-400' } as const

/** 分档价格比例：哪些比例稳定、各档能不能通用 */
export default function TierRatios() {
  const { types, sales, rates, today, tiers } = useData()
  const [open, setOpen] = useState<string | null>(null)
  const [hideWeak, setHideWeak] = useState(true)
  const steps = useMemo(() => tierRatioTable(makeObs(types, sales, rates, today), tiers), [types, sales, rates, today, tiers])
  const shown = hideWeak ? steps.filter((s) => s.verdict !== '数据少') : steps

  return (
    <Card
      title="分档价格比例"
      right={
        <button className="text-xs text-indigo-600" onClick={() => setHideWeak((x) => !x)}>
          {hideWeak ? '显示数据少的' : '隐藏数据少的'}
        </button>
      }
    >
      {shown.length === 0 ? (
        <Empty>数据还不够算比例</Empty>
      ) : (
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-max text-[13px]">
            <thead>
              <tr className="text-xs text-slate-500">
                <th className="sticky left-0 bg-white py-1 pr-3 text-left font-medium dark:bg-slate-900">比例</th>
                {TIERS.map((t) => (
                  <th key={t} className="px-2 py-1 text-right font-medium">
                    {TIER_LABEL[t]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {shown.map((s, i) => (
                <Fragment key={s.key}>
                  {(i === 0 || shown[i - 1].group !== s.group) && (
                    <tr>
                      <td colSpan={4} className="pt-3 pb-1 text-xs font-semibold text-slate-500">
                        {s.group}
                      </td>
                    </tr>
                  )}
                  <tr
                    onClick={() => setOpen(open === s.key ? null : s.key)}
                    className="cursor-pointer border-t border-slate-100 dark:border-slate-800"
                  >
                    <td className="sticky left-0 whitespace-nowrap bg-white py-1.5 pr-2 dark:bg-slate-900">
                      <div>{s.label}</div>
                      <div className={cx('text-[11px]', VERDICT_COLOR[s.verdict])}>
                        {s.verdict}
                        {s.verdict === '各档通用' && s.all ? ` ≈ ${s.all.r < 10 ? s.all.r.toFixed(1) : s.all.r.toFixed(0)}×` : ''}
                      </div>
                    </td>
                    {TIERS.map((t) => {
                      const c = s.tiers[t]
                      return (
                        <td key={t} className="whitespace-nowrap px-1.5 py-1.5 text-right">
                          {c ? (
                            <span className={cx(c.stability === '样本少' && 'text-slate-400')}>
                              <span className={cx('mr-1 inline-block h-2 w-2 rounded-full align-middle', DOT[c.stability])} title={c.stability} />
                              {c.r < 10 ? c.r.toFixed(2) : c.r.toFixed(1)}×
                            </span>
                          ) : (
                            <span className="text-slate-300">–</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                  {open === s.key && (
                    <tr className="bg-slate-50 dark:bg-slate-800/50">
                      <td colSpan={4} className="py-2 text-xs text-slate-600 dark:text-slate-300">
                        <div className="sticky left-0 flex w-[calc(100vw-4rem)] max-w-md flex-col gap-1 px-2">
                          {s.perPlayer.map((p) => (
                            <span key={p.player} className={cx(p.weak && 'text-slate-400')}>
                              {p.player}
                              {p.tier ? `（${TIER_LABEL[p.tier]}）` : '（未分档）'} {p.r.toFixed(2)}×
                              <span className="ml-1 text-slate-400">
                                {p.nA}/{p.nB} 笔{p.weak ? '，太少不计' : ''}
                              </span>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3 space-y-1 text-xs text-slate-500">
        <p>
          <span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />
          稳定：同档各球员差距在 1.5 倍内
          <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-full bg-amber-400" />
          一般：2.2 倍内
          <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-full bg-rose-500" />
          不稳定
          <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-full bg-slate-300" />
          只有一个球员
        </p>
        <p>
          比例只拿同一个球员、同一段时间（45 天一段）的成交来比，所以球员身价高低、新秀行情涨跌不影响比例；越新的成交权重越大。各档比例相差不到 1.5 倍算「各档通用」，否则查价时按档换算。点一行看每个球员的比例。分档在「设置 → 球员分档」里改。
        </p>
      </div>
    </Card>
  )
}
