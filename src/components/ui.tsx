import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Card({ title, right, children, className }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-3xl bg-white p-5 shadow-card ring-1 ring-indigo-100/70 dark:bg-slate-900 dark:ring-slate-800', className)}>
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900 dark:text-slate-100">
              <span className="h-3.5 w-1 rounded-full bg-gradient-to-b from-indigo-400 to-indigo-600" aria-hidden />
              {title}
            </h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

/** group：里面是按钮组（Segmented）时用 div，避免点标题误触第一个按钮 */
export function Field({ label, hint, error, children, group }: { label: string; hint?: ReactNode; error?: ReactNode; children: ReactNode; group?: boolean }) {
  const Tag = group ? 'div' : 'label'
  return (
    <Tag className="block" role={group ? 'group' : undefined} aria-label={group ? label : undefined}>
      <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-400">{label}</span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-red-600 dark:text-red-400">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-slate-500">{hint}</span>
      ) : null}
    </Tag>
  )
}

const inputBase =
  'w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base text-slate-900 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/15 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'

export function Input(props: ComponentProps<'input'>) {
  return <input {...props} className={cx(inputBase, props.className)} />
}

export function Select(props: ComponentProps<'select'>) {
  return <select {...props} className={cx(inputBase, 'appearance-none bg-[length:16px] pr-8', props.className)} />
}

export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'soft' }) {
  const v = {
    primary: 'bg-gradient-to-b from-indigo-500 to-indigo-600 text-white shadow-float hover:from-indigo-600 hover:to-indigo-700 disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none dark:disabled:from-slate-700 dark:disabled:to-slate-700',
    soft: 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-slate-800 dark:text-indigo-200 dark:hover:bg-slate-700',
    ghost: 'text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-slate-800',
    danger: 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-slate-800',
  }[variant]
  return <button {...p} className={cx('rounded-2xl px-4 py-2.5 text-[15px] font-medium transition active:scale-[0.98] disabled:cursor-not-allowed', v, className)} />
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: NoInfer<T>; label: ReactNode }[]; onChange(v: NoInfer<T>): void }) {
  return (
    <div className="flex rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 rounded-xl px-2 py-1.5 text-sm font-medium transition',
            value === o.value ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-950 dark:text-indigo-200' : 'text-slate-500 dark:text-slate-400',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-indigo-50/70 px-3.5 py-3 dark:bg-slate-800/60">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</div>
      {sub && <div className="text-xs tabular-nums text-slate-500">{sub}</div>}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-slate-500">{children}</p>
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'amber' | 'green' | 'red' | 'indigo' }) {
  const t = {
    slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
    green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
    red: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
    indigo: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  }[tone]
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium', t)}>{children}</span>
}
