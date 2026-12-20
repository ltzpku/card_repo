import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { DataProvider, useData } from './data'
import { createLocalStore } from './lib/store'
import { createCloudStore, supabase } from './lib/supabase'
import { cx } from './components/ui'
import Entry from './pages/Entry'
import Check from './pages/Check'
import Board from './pages/Board'
import Trend from './pages/Trend'
import Compare from './pages/Compare'
import Types from './pages/Types'
import Settings from './pages/Settings'
import Login from './pages/Login'

type Tab = 'entry' | 'check' | 'board' | 'trend' | 'compare' | 'types' | 'settings'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'entry', label: '录入', icon: 'M12 5v14M5 12h14' },
  { id: 'check', label: '查价', icon: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.35-4.35' },
  { id: 'board', label: '看板', icon: 'M4 5h16M4 12h16M4 19h10' },
  { id: 'trend', label: '走势', icon: 'M3 17l6-6 4 4 8-8' },
  { id: 'compare', label: '对比', icon: 'M6 20V10M12 20V4M18 20v-7' },
  { id: 'types', label: '卡种', icon: 'M4 6h16v12H4zM8 6v12' },
  { id: 'settings', label: '设置', icon: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z' },
]

function readTab(): Tab {
  const h = location.hash.replace('#/', '') as Tab
  return TABS.some((t) => t.id === h) ? h : 'entry'
}

function Shell({ email }: { email?: string | null }) {
  const { loading, error, store, reload } = useData()
  const [tab, setTab] = useState<Tab>(readTab)
  useEffect(() => {
    const on = () => setTab(readTab())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const go = (t: Tab) => {
    location.hash = '#/' + t
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24 text-slate-900 dark:bg-slate-950 dark:text-slate-100 sm:pb-8">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <h1 className="text-base font-bold">球星卡价格记录</h1>
          <nav className="hidden gap-1 sm:flex">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => go(t.id)} className={cx('rounded-lg px-3 py-1.5 text-sm font-medium', tab === t.id ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800')}>
                {t.label}
              </button>
            ))}
          </nav>
          {store.mode === 'local' && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 sm:hidden">本地模式</span>}
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-4">
        {error ? (
          <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
            读取数据出错：{error}
            <button className="ml-2 underline" onClick={() => reload()}>
              重试
            </button>
          </div>
        ) : loading ? (
          <p className="py-10 text-center text-sm text-slate-500">加载中…</p>
        ) : (
          <>
            {tab === 'entry' && <Entry />}
            {tab === 'check' && <Check />}
            {tab === 'board' && <Board />}
            {tab === 'trend' && <Trend />}
            {tab === 'compare' && <Compare />}
            {tab === 'types' && <Types />}
            {tab === 'settings' && <Settings email={email} />}
          </>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 sm:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="grid grid-cols-6">
          {TABS.filter((t) => t.id !== 'types').map((t) => (
            <button key={t.id} onClick={() => go(t.id)} className={cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', tab === t.id ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500')}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={t.icon} />
              </svg>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!supabase)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  const store = useMemo(() => (supabase && userId ? createCloudStore(supabase) : createLocalStore()), [userId])

  if (!ready) return <p className="py-20 text-center text-sm text-slate-500">加载中…</p>
  if (supabase && !session) return <Login sb={supabase} />
  return (
    <DataProvider key={userId ?? 'local'} store={store}>
      <Shell email={session?.user.email} />
    </DataProvider>
  )
}
