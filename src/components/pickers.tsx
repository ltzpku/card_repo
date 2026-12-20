import { useMemo, useState } from 'react'
import { useData } from '../data'
import { sortTypes } from '../lib/stats'
import type { CardType } from '../lib/types'
import { typeLabel } from '../lib/types'
import { Button, Field, Input, Segmented, Select } from './ui'

export function usePlayers(): string[] {
  const { types } = useData()
  return useMemo(() => [...new Set(types.map((t) => t.player))].sort((a, b) => a.localeCompare(b, 'zh')), [types])
}

export function useTypesOf(player: string): CardType[] {
  const { types } = useData()
  return useMemo(() => sortTypes(types.filter((t) => t.player === player)), [types, player])
}

/** 看板 / 走势：选球员 + 卡种（两个页面共用同一个选择） */
export function SelectionBar() {
  const { sel, setSel } = useData()
  const players = usePlayers()
  const player = players.includes(sel.player) ? sel.player : players[0] ?? ''
  const ts = useTypesOf(player)
  const typeId = ts.some((t) => t.id === sel.typeId) ? sel.typeId : ts[0]?.id ?? ''
  return (
    <div className="grid grid-cols-2 gap-2">
      <Select aria-label="球员" value={player} onChange={(e) => setSel({ player: e.target.value, typeId: '' })}>
        {players.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </Select>
      <Select aria-label="卡种" value={typeId} onChange={(e) => setSel({ player, typeId: e.target.value })}>
        {ts.map((t) => (
          <option key={t.id} value={t.id}>
            {typeLabel(t)}
          </option>
        ))}
      </Select>
    </div>
  )
}

export function useSelectedType(): CardType | undefined {
  const { sel } = useData()
  const players = usePlayers()
  const player = players.includes(sel.player) ? sel.player : players[0] ?? ''
  const ts = useTypesOf(player)
  return ts.find((t) => t.id === sel.typeId) ?? ts[0]
}

/** 新建卡种的小表单 */
export function NewTypeForm({ player, onCreated, onCancel }: { player?: string; onCreated(t: CardType): void; onCancel?(): void }) {
  const { addType } = useData()
  const players = usePlayers()
  const [p, setP] = useState(player ?? '')
  const [series, setSeries] = useState('TC')
  const [custom, setCustom] = useState('')
  const [run, setRun] = useState('')
  const [auto, setAuto] = useState<'0' | '1'>('0')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const seriesName = series === '其他' ? custom.trim() : series

  async function submit() {
    setErr(null)
    if (!p.trim()) return setErr('先填球员')
    if (!seriesName) return setErr('填一下系列名')
    const n = run.trim() ? Number(run) : null
    if (n !== null && (!Number.isInteger(n) || n <= 0)) return setErr('限编要是正整数，没有编号就留空')
    setBusy(true)
    try {
      onCreated(await addType({ player: p.trim(), series: seriesName, print_run: n, is_auto: auto === '1', note: null }))
    } catch (e) {
      setErr((e as Error).message.includes('duplicate') ? '这个卡种已经有了' : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-dashed border-indigo-300 bg-indigo-50/50 p-3 dark:border-indigo-800 dark:bg-indigo-950/30">
      {player === undefined && (
        <Field label="球员">
          <Input list="players-list" value={p} onChange={(e) => setP(e.target.value)} placeholder="例如 Cooper Flagg" />
          <datalist id="players-list">
            {players.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
      )}
      <Field label="系列" group>
        <Segmented
          value={series}
          onChange={setSeries}
          options={[
            { value: 'TC', label: 'TC' },
            { value: 'TCU', label: 'TCU' },
            { value: '其他', label: '其他' },
          ]}
        />
      </Field>
      {series === '其他' && <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="系列名，例如 Prizm" />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="限编" hint="没有编号就留空">
          <Input inputMode="numeric" value={run} onChange={(e) => setRun(e.target.value.replace(/\D/g, ''))} placeholder="150" />
        </Field>
        <Field label="签字" group>
          <Segmented
            value={auto}
            onChange={setAuto}
            options={[
              { value: '0', label: '无签' },
              { value: '1', label: '签字' },
            ]}
          />
        </Field>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2">
        <Button onClick={submit} disabled={busy} className="flex-1">
          添加卡种
        </Button>
        {onCancel && (
          <Button variant="soft" onClick={onCancel}>
            取消
          </Button>
        )}
      </div>
    </div>
  )
}
