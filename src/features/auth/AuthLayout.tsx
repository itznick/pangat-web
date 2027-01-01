import * as React from 'react'
import { Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { PangatLogo } from '@/components/ui/PangatLogo'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { buttonVariants } from '@/components/ui/button'

/** One card in the middle of the page: signing in, passwords and two-step sign-in all look the same. */
export function AuthLayout({ title, sub, back, children, footer }: { title: string; sub?: React.ReactNode; back?: { to: string; label: string }; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface text-ink">
      <header className="flex min-h-16 items-center justify-between px-3 sm:px-5">
        {back ? <Link to={back.to} className={buttonVariants({ variant: 'ghost' })}><ArrowLeft className="h-5 w-5" /> {back.label}</Link> : <span />}
        <ThemeToggle />
      </header>
      <main className="flex flex-1 flex-col items-center gap-4 px-4 pb-10 sm:justify-center">
        <div className="w-full max-w-[440px] rounded-[32px] bg-surface-low px-5 py-6 sm:p-8">
          <PangatLogo size="lg" />
          <h1 className="mt-4 font-heading text-[32px] font-semibold leading-9 [text-wrap:balance]">{title}</h1>
          {sub && <p className="mt-1.5 text-base leading-6 text-ink-2">{sub}</p>}
          <div className="mt-5 space-y-4">{children}</div>
        </div>
        {footer}
      </main>
    </div>
  )
}
