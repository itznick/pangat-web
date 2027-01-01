import * as React from "react"
import { cn } from "@/lib/utils"

interface PageHeaderProps {
  title: string
  /** One line under the title: what this page is counting, or how things stand now */
  sub?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}

/** The one page header every console screen uses: the title, how things stand, and what you can do here. */
export function PageHeader({ title, sub, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 pb-1 pt-4 sm:px-6 sm:pt-5", className)}>
      <div className="min-w-0">
        <h1 className="font-heading text-[26px] font-semibold leading-8 text-ink sm:text-[30px] sm:leading-9">{title}</h1>
        {sub && <div className="[overflow-wrap:anywhere] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-[22px] text-ink-2">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/** Standard page shell: header + padded, full-width content area. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-full flex-col overflow-auto bg-surface text-ink">{children}</div>
}
