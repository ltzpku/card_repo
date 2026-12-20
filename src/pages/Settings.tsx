import { useState } from 'react'
import { useData } from '../data'
import { Button, Card, Field, Input, Segmented } from '../components/ui'
import { usePlayers } from '../components/pickers'
import { TIERS, TIER_HINT, TIER_LABEL, tierOf, type Tier } from '../lib/ratios'
import { NeedSqlError } from '../lib/store'
import { rowsFromSheetCsv, toCsv, type ImportRow } from '../lib/csv'
import { supabase } from '../lib/supabase'

export default function Settings({ email }: { email?: string | null }) {
  const { store, rates, saveRates, types, sales, importRows, tiers, saveTiers } = useData()
  const players = usePlayers()
  const [tierMsg, setTierMsg] = useState<string | null>(null)
  async function setTier(p: string, t: Tier) {
    setTierMsg(null)
    try {
      await saveTiers({ ...tiers, [p]: t })
    } catch (e) {
      setTierMsg(e instanceof NeedSqlError ? 'SQL' : '保存失败：' + (e as Error).message)
    }
  }
  const [usd, setUsd] = useState(String(rates.usd_cny))
  const [eur, setEur] = useState(String(rates.eur_cny))
  const [rateMsg, setRateMsg] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ rows: ImportRow[]; errors: string[]; name: string } | null>(null)
  const [importMsg, setImportMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function fetchRates() {
    setRateMsg('更新中…')
    try {
      const r = await fetch('https://api.frankfurter.app/latest?from=EUR&to=CNY,USD')
      const j = (await r.json()) as { date: string; rates: { CNY: number; USD: number } }
      const e = j.rates.CNY
      const u = j.rates.CNY / j.rates.USD
      setEur(e.toFixed(4))
      setUsd(u.toFixed(4))
      await saveRates({ usd_cny: Number(u.toFixed(4)), eur_cny: Number(e.toFixed(4)) })
      setRateMsg(`已更新为 ${j.date} 欧洲央行参考汇率`)
    } catch (e) {
      setRateMsg('联网更新失败：' + (e as Error).message)
    }
  }

  async function onFile(f: File) {
    setImportMsg(null)
    const text = await f.text()
    setPreview({ ...rowsFromSheetCsv(text), name: f.name })
  }

  async function doImport() {
    if (!preview) return
    setBusy(true)
    try {
      const n = await importRows(preview.rows)
      setImportMsg(`已导入 ${n} 条`)
      setPreview(null)
    } catch (e) {
      setImportMsg('导入失败：' + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function exportCsv() {
    const blob = new Blob([toCsv(types, sales)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `卡价记录-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-4">
      <Card title="账号">
        {store.mode === 'cloud' ? (
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm">
              <div className="text-slate-500">云端同步 · 已登录</div>
              <div className="font-medium">{email}</div>
            </div>
            <Button variant="soft" onClick={() => supabase?.auth.signOut()}>
              退出
            </Button>
          </div>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            现在是<strong>本地模式</strong>：数据只存在这个浏览器里，换设备看不到，清浏览器数据会丢。按 README 配好 Supabase 后就会变成云端同步。记得定期导出 CSV 备份。
          </p>
        )}
      </Card>

      <Card title="卡种管理">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-slate-600 dark:text-slate-400">共 {types.length} 个卡种，可以加备注、删除没用到的卡种。</p>
          <Button variant="soft" className="shrink-0 whitespace-nowrap" onClick={() => (location.hash = '#/types')}>
            打开
          </Button>
        </div>
      </Card>

      <Card title="球员分档">
        <p className="mb-3 text-xs text-slate-500">
          {TIERS.map((t) => `${TIER_LABEL[t]}：${TIER_HINT[t]}`).join('；')}。查价换算时优先参考同档球员的价格比例。
        </p>
        <ul className="space-y-2">
          {players.map((p) => (
            <li key={p} className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-sm font-medium">{p}</span>
              <div className="w-48 shrink-0">
                <Segmented
                  value={String(tierOf(p, tiers) ?? '')}
                  onChange={(v) => setTier(p, Number(v) as Tier)}
                  options={TIERS.map((t) => ({ value: String(t), label: TIER_LABEL[t] }))}
                />
              </div>
            </li>
          ))}
        </ul>
        {tierMsg === 'SQL' ? (
          <div className="mt-3 rounded-2xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            已保存在这台设备上。要在其他设备同步，请在 Supabase → SQL Editor 运行一次：
            <code className="mt-1 block select-all break-all rounded bg-white/70 p-1.5 font-mono dark:bg-black/30">
              alter table public.settings add column if not exists player_tiers jsonb not null default '{}'::jsonb;
            </code>
          </div>
        ) : (
          tierMsg && <p className="mt-2 text-xs text-rose-600">{tierMsg}</p>
        )}
      </Card>

      <Card title="汇率（1 单位 = 多少人民币）">
        <div className="grid grid-cols-2 gap-3">
          <Field label="美元">
            <Input inputMode="decimal" value={usd} onChange={(e) => setUsd(e.target.value)} />
          </Field>
          <Field label="欧元">
            <Input inputMode="decimal" value={eur} onChange={(e) => setEur(e.target.value)} />
          </Field>
        </div>
        <div className="mt-3 flex gap-2">
          <Button
            onClick={async () => {
              await saveRates({ usd_cny: Number(usd), eur_cny: Number(eur) })
              setRateMsg('已保存')
            }}
            disabled={!(Number(usd) > 0 && Number(eur) > 0)}
          >
            保存
          </Button>
          <Button variant="soft" onClick={fetchRates}>
            联网更新
          </Button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {rateMsg ?? (rates.updated_at ? `上次更新：${rates.updated_at.slice(0, 10)}` : '默认值为 2026-12-15 汇率')}。所有美元、欧元记录都按这里的汇率折算人民币。
        </p>
      </Card>

      <Card title="导入">
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">
          支持原来 Claude 表格「录入」页导出的 CSV（留空的球员、卡种会按上一行补齐），也支持本 App 导出的 CSV。缺的卡种会自动建。
        </p>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
          className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-indigo-700"
        />
        {preview && (
          <div className="mt-3 space-y-2 rounded-2xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <div>
              {preview.name}：识别出 <strong>{preview.rows.length}</strong> 条，涉及 {new Set(preview.rows.map((r) => r.player)).size} 位球员
              {preview.errors.length > 0 && <span className="text-amber-700">，{preview.errors.length} 行有问题会跳过</span>}
            </div>
            {preview.errors.slice(0, 5).map((e) => (
              <div key={e} className="text-xs text-amber-700">
                {e}
              </div>
            ))}
            {sales.length > 0 && <div className="text-xs text-slate-500">注意：现有 {sales.length} 条记录会保留，导入的是新增，重复导入会出现重复记录。</div>}
            <div className="flex gap-2">
              <Button onClick={doImport} disabled={busy || !preview.rows.length}>
                {busy ? '导入中…' : `导入 ${preview.rows.length} 条`}
              </Button>
              <Button variant="soft" onClick={() => setPreview(null)}>
                取消
              </Button>
            </div>
          </div>
        )}
        {importMsg && <p className="mt-2 text-sm text-emerald-700">{importMsg}</p>}
      </Card>

      <Card title="导出备份">
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">
          共 {sales.length} 条成交、{types.length} 个卡种。导出的 CSV 可以用 Excel 打开，也能再导入回来或迁移到别的数据库。
        </p>
        <Button variant="soft" onClick={exportCsv} disabled={!sales.length}>
          导出 CSV
        </Button>
      </Card>
    </div>
  )
}
