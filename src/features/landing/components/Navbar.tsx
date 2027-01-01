import * as React from "react"
import { Link } from "react-router"
import { Menu } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { CloseButton } from "@/components/ui/close-button"
import { Drawer, DrawerTitle } from "@/components/ui/drawer"
import { PangatLogo } from "@/components/ui/PangatLogo"
import { ThemeToggle } from "@/components/ui/ThemeToggle"

const LINKS = [["#how", "How it works"], ["#pricing", "Prices"]] as const

export function Navbar({ onOpenPilot }: { onOpenPilot: () => void }) {
  const [open, setOpen] = React.useState(false)
  const link = buttonVariants({ variant: "ghost" })
  return (
    <header className="mx-auto flex max-w-[1280px] items-center gap-1 px-4 py-3 sm:px-8">
      <Link to="/" className="mr-auto flex min-h-11 items-center gap-2.5">
        <PangatLogo size="sm" />
        <span className="font-heading text-[22px] font-bold leading-none">Pangat</span>
      </Link>
      <nav aria-label="Main" className="hidden items-center md:flex">
        {LINKS.map(([to, label]) => <a key={to} href={to} className={link}>{label}</a>)}
        <Link to="/login" className={link}>Sign in</Link>
      </nav>
      <ThemeToggle />
      <Button variant="secondary" className="hidden md:inline-flex" onClick={onOpenPilot}>Book a free demo</Button>
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu className="h-6 w-6" /></Button>
      <Drawer open={open} onClose={() => setOpen(false)}>
        <div className="px-5 pb-6">
          <div className="flex items-center justify-between"><DrawerTitle>Menu</DrawerTitle><CloseButton onClick={() => setOpen(false)} /></div>
          <nav aria-label="Menu" className="mt-2 grid">
            {LINKS.map(([to, label]) => <a key={to} href={to} onClick={() => setOpen(false)} className="flex min-h-12 items-center text-lg font-semibold">{label}</a>)}
            <Link to="/login" className="flex min-h-12 items-center text-lg font-semibold">Sign in</Link>
          </nav>
          <Button variant="secondary" size="lg" className="mt-4 w-full" onClick={() => { setOpen(false); onOpenPilot() }}>Book a free demo</Button>
        </div>
      </Drawer>
    </header>
  )
}
