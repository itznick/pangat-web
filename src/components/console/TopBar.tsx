import * as React from "react"
import { Tooltip } from "@/components/ui/tooltip"
import { ChevronRight, LifeBuoy, MessageSquareText, Search } from "lucide-react"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { NotificationsMenu, type Notice } from "./NotificationsMenu"
import { useConsoleUi } from "./useConsoleUi"
import { ThemeToggle } from "@/components/ui/ThemeToggle"

interface TopBarProps {
  /** Trail shown after the sidebar toggle, e.g. ["Orders & Settlements"] */
  trail: string[]
  /** Short brand/outlet name shown on phones in place of the trail */
  mobileTitle?: string
  notices: Notice[]
  noticesLoading?: boolean
  noticesFailed?: boolean
  feedbackHref: string
  helpHref: string
  /** Extra controls rendered before the bell (e.g. a primary action) */
  actions?: React.ReactNode
}

/** Slim application bar: sidebar toggle · breadcrumb · global search · feedback / help / notifications. */
export function TopBar({ trail, mobileTitle, notices, noticesLoading, noticesFailed, feedbackHref, helpHref, actions }: TopBarProps) {
  const setPalette = useConsoleUi((s) => s.setPalette)
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-1.5 bg-surface px-2 sm:px-4">
      <SidebarTrigger />

      {/* Breadcrumb (desktop) / title (phone) */}
      <nav aria-label="Breadcrumb" className="ml-1 hidden min-w-0 items-center gap-1.5 text-[15px] md:flex lg:shrink-0">
        {trail.map((t, i) => (
          <React.Fragment key={t + i}>
            {i > 0 && <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-ink-2 xl:block" />}
            <span className={i === trail.length - 1 ? "max-w-[16rem] truncate font-semibold text-ink" : "hidden max-w-[12rem] truncate text-ink-2 xl:inline"}>{t}</span>
          </React.Fragment>
        ))}
      </nav>
      <p className="ml-1 min-w-0 truncate font-heading text-lg font-semibold text-ink md:hidden">{mobileTitle || trail[trail.length - 1]}</p>

      {/* Global search */}
      <button
        type="button"
        onClick={() => setPalette(true)}
        className="group mx-auto hidden h-11 w-full min-w-0 max-w-[420px] items-center gap-2.5 rounded-full bg-surface-mid px-4 text-[15px] text-ink-2 hover:bg-surface-high lg:flex"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="flex-1 truncate text-left">Search pages and actions</span>
        <span className="flex gap-1">
          <kbd className="rounded-md bg-surface-low px-1.5 py-0.5 text-[13px] text-ink-2">{isMac ? "⌘" : "Ctrl"}</kbd>
          <kbd className="rounded-md bg-surface-low px-1.5 py-0.5 text-[13px] text-ink-2">K</kbd>
        </span>
      </button>

      <div className="ml-auto flex items-center gap-1 lg:ml-0">
        <Tooltip label="Search" hint={isMac ? "⌘ K" : "Ctrl K"}>
          <button
            type="button"
            onClick={() => setPalette(true)}
            aria-label="Search"
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink-2 hover:bg-surface-high hover:text-ink lg:hidden"
          >
            <Search className="h-5 w-5" />
          </button>
        </Tooltip>
        {actions}
        <a
          href={feedbackHref}
          className="hidden h-11 items-center gap-2 rounded-full px-3.5 text-[15px] font-medium text-ink-2 hover:bg-surface-high hover:text-ink 2xl:flex"
        >
          <MessageSquareText className="h-5 w-5" /> Feedback
        </a>
        <a
          href={helpHref}
          target="_blank"
          rel="noreferrer"
          className="hidden h-11 items-center gap-2 rounded-full px-3.5 text-[15px] font-medium text-ink-2 hover:bg-surface-high hover:text-ink xl:flex"
        >
          <LifeBuoy className="h-5 w-5" /> Help
        </a>
        <ThemeToggle />
        <NotificationsMenu items={notices} loading={noticesLoading} failed={noticesFailed} />
      </div>
    </header>
  )
}
