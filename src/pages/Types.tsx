import { useMemo, useState } from 'react'
import { useData } from '../data'
import { NewTypeForm, usePlayers } from '../components/pickers'
import { Button, Card, Empty, Input } from '../components/ui'
import { sortTypes } from '../lib/stats'
import { typeLabel } from '../lib/types'

export default function Types() {
  const { types, sales, updateType, deleteType } = useData()
  const players = usePlayers()
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of sales) m.set(s.card_type_id, (m.get(s.card_type_id) ?? 0) + 1)
    return m
  }, [sales])

  return (
    <div className="space-y-4">
      <Card title="卡种" right={!adding && <Button variant="ghost" onClick={() => setAdding(true)}>＋ 新卡种</Button>}>
        {adding && <div className="mb-4"><NewTypeForm onCreated={() => setAdding(false)} onCancel={() => setAdding(false)} /></div>}
        {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
        {players.length === 0 && <Empty>还没有卡种</Empty>}
        <div className="space-y-5">
          {players.map((p) => (
            <div key={p}>
              <h3 className="mb-1 text-sm font-semibold text-slate-800 dark:text-slate-200">{p}</h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortTypes(types.filter((t) => t.player === p)).map((t) => (
                  <li key={t.id} className="flex items-center gap-2 py-2">
                    <div className="w-32 shrink-0 text-sm">
                      <div className="font-medium">{typeLabel(t)}</div>
                      <div className="text-xs text-slate-500">{counts.get(t.id) ?? 0} 笔</div>
                    </div>
                    <Input
                      defaultValue={t.note ?? ''}
                      placeholder="备注，例如：#251 正黄折"
                      className="py-1.5 text-sm"
                      onBlur={(e) => {
                        const v = e.target.value.trim() || null
                        if (v !== t.note) void updateType(t.id, { note: v })
                      }}
                    />
                    {!counts.get(t.id) && (
                      <Button
                        variant="danger"
                        className="px-2 py-1 text-sm"
                        onClick={async () => {
                          setErr(null)
                          try {
                            await deleteType(t.id)
                          } catch (e) {
                            setErr((e as Error).message)
                          }
                        }}
                      >
                        删
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
