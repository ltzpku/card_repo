import { useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../data'
import { NewTypeForm, usePlayers, useTypesOf } from '../components/pickers'
import { Badge, Button, Card, Empty, Field, Input, Segmented, Select } from '../components/ui'
import { parseDateShorthand, todayISO } from '../lib/date'
import { fmtMoney, toCny } from '../lib/stats'
import type { Currency, Sale } from '../lib/types'
import { CURRENCY_SIGN, typeLabel } from '../lib/types'

const LAST_KEY = 'ct.entry.last.v1'
interface Last {
  player: string
  typeId: string
  currency: Currency
  platform: string
}

function loadLast(): Last {
  try {
    return { player: '', typeId: '', currency: 'CNY', platform: '', ...JSON.parse(localStorage.getItem(LAST_KEY) || '{}') }
  } catch {
    return { player: '', typeId: '', currency: 'CNY', platform: '' }
  }
}

export default function Entry() {
  const { types, sales, rates, addSale, updateSale, deleteSale } = useData()
  const players = usePlayers()
  const last = useMemo(loadLast, [])
  const [player, setPlayer] = useState(last.player)
  const [typeId, setTypeId] = useState(last.typeId)
  const [serial, setSerial] = useState('')
  const [price, setPrice] = useState('')
  const [currency, setCurrency] = useState<Currency>(last.currency)
  const [date, setDate] = useState('')
  const [platform, setPlatform] = useState(last.platform)
  const [grade, setGrade] = useState('')
  const [note, setNote] = useState('')
  const [more, setMore] = useState(false)
  const [newType, setNewType] = useState(false)
  const [newPlayer, setNewPlayer] = useState(false)
  const [editing, setEditing] = useState<Sale | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const serialRef = useRef<HTMLInputElement>(null)

  // 首次进入时，默认选第一个球员 / 卡种
  const effPlayer = player || players[0] || ''
  const ts = useTypesOf(effPlayer)
  const effTypeId = ts.some((t) => t.id === typeId) ? typeId : ts[0]?.id ?? ''
  const type = types.find((t) => t.id === effTypeId)

  useEffect(() => {
    try {
      localStorage.setItem(LAST_KEY, JSON.stringify({ player: effPlayer, typeId: effTypeId, currency, platform }))
    } catch {
      /* 忽略 */
    }
  }, [effPlayer, effTypeId, currency, platform])

  const parsedDate = date.trim() ? parseDateShorthand(date) : todayISO()
  const serialNum = serial ? Number(serial) : null
  const serialBad = serialNum !== null && type?.print_run != null && (serialNum < 1 || serialNum > type.print_run)
  const priceNum = price ? Number(price.replace(',', '.')) : NaN
  const canSave = !!type && isFinite(priceNum) && priceNum >= 0 && !!parsedDate && !serialBad && !busy

  const platforms = useMemo(() => [...new Set(sales.map((s) => s.platform).filter(Boolean) as string[])], [sales])
  const recent = useMemo(() => [...sales].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).slice(0, 8), [sales])
  const typeById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types])

  function reset() {
    setSerial('')
    setPrice('')
    setDate('')
    setGrade('')
    setNote('')
    setEditing(null)
  }

  function startEdit(s: Sale) {
    const t = typeById.get(s.card_type_id)
    if (!t) return
    setEditing(s)
    setPlayer(t.player)
    setTypeId(t.id)
    setSerial(s.serial ? String(s.serial) : '')
    setPrice(String(s.price))
    setCurrency(s.currency)
    setDate(s.sold_on)
    setPlatform(s.platform ?? '')
    setGrade(s.grade ?? '')
    setNote(s.note ?? '')
    setMore(!!(s.grade || s.note))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function save() {
    if (!canSave || !type || !parsedDate) return
    setBusy(true)
    setMsg(null)
    const row = {
      card_type_id: type.id,
      serial: serialNum,
      price: priceNum,
      currency,
      sold_on: parsedDate,
      platform: platform.trim() || null,
      grade: grade.trim() || null,
      note: note.trim() || null,
    }
    try {
      if (editing) await updateSale(editing.id, row)
      else await addSale(row)
      const desc = `${type.player} ${typeLabel(type)}${serialNum ? ` #${serialNum}` : ''} ${CURRENCY_SIGN[currency]}${priceNum}`
      setMsg({ tone: 'ok', text: `${editing ? '已更新' : '已保存'}：${desc}` })
      reset()
      serialRef.current?.focus()
    } catch (e) {
      setMsg({ tone: 'err', text: '保存失败：' + (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  if (!types.length && !newType)
    return (
      <Card title="先建一个卡种">
        <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">还没有卡种。先填球员和卡种；已有表格数据的话，也可以去「设置」导入 CSV。</p>
        <NewTypeForm
          onCreated={(t) => {
            setPlayer(t.player)
            setTypeId(t.id)
          }}
        />
      </Card>
    )

  return (
    <div className="space-y-4">
      <Card title={editing ? '修改这条记录' : '录入成交'} right={editing && <Button variant="ghost" onClick={reset}>取消修改</Button>}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="球员">
              {newPlayer ? (
                <Input autoFocus placeholder="新球员名字" onBlur={(e) => { if (e.target.value.trim()) { setPlayer(e.target.value.trim()); setNewType(true) } setNewPlayer(false) }} />
              ) : (
                <Select
                  value={effPlayer}
                  onChange={(e) => {
                    if (e.target.value === '__new') return setNewPlayer(true)
                    setPlayer(e.target.value)
                    setTypeId('')
                  }}
                >
                  {players.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                  {player && !players.includes(player) && <option>{player}</option>}
                  <option value="__new">＋ 新球员…</option>
                </Select>
              )}
            </Field>
            <Field label="卡种">
              <Select
                value={effTypeId}
                onChange={(e) => (e.target.value === '__new' ? setNewType(true) : setTypeId(e.target.value))}
              >
                {ts.map((t) => (
                  <option key={t.id} value={t.id}>
                    {typeLabel(t)}
                  </option>
                ))}
                <option value="__new">＋ 新卡种…</option>
              </Select>
            </Field>
          </div>

          {newType && (
            <NewTypeForm
              player={effPlayer}
              onCreated={(t) => {
                setPlayer(t.player)
                setTypeId(t.id)
                setNewType(false)
              }}
              onCancel={() => setNewType(false)}
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field
              label="编号"
              hint={type?.print_run ? (serialNum ? `${serialNum}/${type.print_run}` : `留空 = 序号未知`) : '这个卡种没有编号'}
              error={serialBad ? `超出 1–${type?.print_run}` : undefined}
            >
              <Input ref={serialRef} inputMode="numeric" value={serial} disabled={!type?.print_run} onChange={(e) => setSerial(e.target.value.replace(/\D/g, ''))} placeholder={type?.print_run ? `1–${type.print_run}` : '–'} />
            </Field>
            <Field label="日期" hint={date.trim() ? (parsedDate ? `→ ${parsedDate}` : undefined) : '留空 = 今天'} error={date.trim() && !parsedDate ? '看不懂，例如 1128 / 11.28' : undefined}>
              <Input inputMode="decimal" value={date} onChange={(e) => setDate(e.target.value)} placeholder="1128" />
            </Field>
          </div>

          <Field label="价格" hint={isFinite(priceNum) && currency !== 'CNY' ? `≈ ${fmtMoney(toCny({ price: priceNum, currency }, rates))}` : undefined}>
            <div className="flex gap-2">
              <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0" className="flex-1" />
              <div className="w-40 shrink-0">
                <Segmented
                  value={currency}
                  onChange={setCurrency}
                  options={[
                    { value: 'CNY', label: '¥' },
                    { value: 'USD', label: '$' },
                    { value: 'EUR', label: '€' },
                  ]}
                />
              </div>
            </div>
          </Field>

          <Field label="平台 / 来源">
            <Input list="platforms" value={platform} onChange={(e) => setPlatform(e.target.value)} placeholder="eBay、闲鱼、卡淘…（可留空）" />
            <datalist id="platforms">
              {platforms.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </Field>

          {more ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="品相 / 评级">
                <Input value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="裸卡、PSA 10…" />
              </Field>
              <Field label="备注">
                <Input value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>
          ) : (
            <button type="button" onClick={() => setMore(true)} className="text-sm text-indigo-600 dark:text-indigo-400">
              ＋ 品相、备注
            </button>
          )}

          <Button onClick={save} disabled={!canSave} className="w-full py-3 text-base">
            {editing ? '保存修改' : '保存'}
          </Button>
          {msg && <p className={msg.tone === 'ok' ? 'text-sm text-emerald-700 dark:text-emerald-400' : 'text-sm text-red-600'}>{msg.text}</p>}
          <p className="text-xs text-slate-500">保存后会记住球员、卡种、货币和平台，下一条只填编号、价格、日期。</p>
        </div>
      </Card>

      <Card title="最近录入">
        {recent.length === 0 ? (
          <Empty>还没有记录</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {recent.map((s) => {
              const t = typeById.get(s.card_type_id)
              return (
                <li key={s.id} className="flex items-center gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {t?.player} · {t ? typeLabel(t) : '?'} {s.serial ? <span className="text-slate-500">#{s.serial}</span> : null}
                    </div>
                    <div className="text-xs text-slate-500">
                      {s.sold_on} {s.platform && <Badge>{s.platform}</Badge>}
                    </div>
                  </div>
                  <div className="text-right text-sm font-semibold tabular-nums">
                    {CURRENCY_SIGN[s.currency]}
                    {s.price.toLocaleString('zh-CN')}
                  </div>
                  <Button variant="ghost" className="px-2 py-1 text-sm" onClick={() => startEdit(s)}>
                    改
                  </Button>
                  <Button
                    variant="danger"
                    className="px-2 py-1 text-sm"
                    onClick={() => {
                      if (confirm('删除这条记录？')) void deleteSale(s.id)
                    }}
                  >
                    删
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
