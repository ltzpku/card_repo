import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Button, Card, Field, Input, Segmented } from '../components/ui'

export default function Login({ sb }: { sb: SupabaseClient }) {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function go() {
    setBusy(true)
    setMsg(null)
    const { error } = mode === 'in' ? await sb.auth.signInWithPassword({ email, password: pw }) : await sb.auth.signUp({ email, password: pw })
    setBusy(false)
    if (error) setMsg({ ok: false, text: error.message })
    else if (mode === 'up') setMsg({ ok: true, text: '注册成功。如果收到确认邮件，点邮件里的链接后再回来登录。' })
  }

  return (
    <div className="mx-auto max-w-sm px-4 pt-16">
      <h1 className="mb-6 text-center text-2xl font-bold text-slate-900 dark:text-white">球星卡价格记录</h1>
      <Card>
        <div className="space-y-3">
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'in', label: '登录' },
              { value: 'up', label: '注册' },
            ]}
          />
          <Field label="邮箱">
            <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="密码" hint={mode === 'up' ? '至少 6 位' : undefined}>
            <Input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
          </Field>
          <Button className="w-full" onClick={go} disabled={busy || !email || pw.length < 6}>
            {mode === 'in' ? '登录' : '注册'}
          </Button>
          {msg && <p className={msg.ok ? 'text-sm text-emerald-700' : 'text-sm text-red-600'}>{msg.text}</p>}
        </div>
      </Card>
    </div>
  )
}
