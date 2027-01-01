import { useEffect, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { PangatLogo } from '@/components/ui/PangatLogo'
import { ThemeToggle } from '@/components/ui/ThemeToggle'

/** Shared frame for the privacy policy and terms: one easy column to read. */
export function LegalLayout({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  // Privacy and Terms link to each other: open each at the top, or at the section the link names (#request)
  const { hash, pathname } = useLocation()
  useEffect(() => {
    const el = hash ? document.getElementById(hash.slice(1)) : null
    if (el) el.scrollIntoView()
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, hash])
  const link = 'inline-flex min-h-11 items-center font-semibold text-leaf underline-offset-4 hover:underline'
  return (
    <div className="min-h-dvh bg-surface text-ink">
      <header className="mx-auto flex max-w-3xl items-center gap-1 px-4 py-3 sm:px-8">
        <Link to="/" className="mr-auto flex min-h-11 items-center gap-2.5">
          <PangatLogo size="sm" />
          <span className="font-heading text-[22px] font-bold leading-none">Pangat</span>
        </Link>
        <ThemeToggle />
        <Link to="/" className={buttonVariants({ variant: 'ghost' })}><ArrowLeft className="h-5 w-5" /> Home</Link>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-4 sm:px-8 sm:pt-8">
        <h1 className="font-heading text-[32px] font-bold leading-9 tracking-[-0.015em] sm:text-[40px] sm:leading-[44px]">{title}</h1>
        <p className="mt-2 text-[15px] text-ink-2">Last updated {updated}</p>
        <div className="mt-8 space-y-9 text-[17px] leading-7">{children}</div>
        <nav className="mt-12 flex flex-wrap gap-x-6 border-t border-line pt-4 text-[15px]" aria-label="Legal">
          <Link to="/privacy" className={link}>Privacy policy</Link>
          <Link to="/terms" className={link}>Terms of service</Link>
          <Link to="/privacy#request" className={link}>Your data rights</Link>
        </nav>
      </main>
    </div>
  )
}

export function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6">
      <h2 className="font-heading text-[22px] font-semibold leading-7">{title}</h2>
      <div className="mt-2.5 space-y-3">{children}</div>
    </section>
  )
}

export const ul = 'list-disc space-y-2 pl-5 marker:text-leaf'
