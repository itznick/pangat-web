import { CookingPot, QrCode, ReceiptIndianRupee, Utensils } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ToneShape } from "@/components/ui/status"

const STEPS = [
  ["turn", QrCode, "Scan", "Your menu opens in the browser."],
  ["turn", Utensils, "Order", "Less spicy, extra pav, exactly as they like it."],
  ["hand", CookingPot, "Cook", "The kitchen chimes. Every note is on the ticket."],
  ["good", ReceiptIndianRupee, "Pay", "At the counter or by UPI. The GST bill is ready."],
] as const

/** One band of the page: a heading, one line under it, then the content */
export function Band({ id, title, sub, tinted, children }: { id?: string; title: string; sub: string; tinted?: boolean; children?: React.ReactNode }) {
  return (
    <section id={id} className={tinted ? "scroll-mt-4 bg-surface-mid" : "scroll-mt-4"}>
      <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-8 sm:py-16">
        <h2 className="max-w-[18ch] font-heading text-[32px] font-bold leading-9 tracking-[-0.015em] [text-wrap:balance] sm:text-[40px] sm:leading-[44px]">{title}</h2>
        <p className="mt-3 max-w-[56ch] text-lg leading-7 text-ink-2">{sub}</p>
        {children}
      </div>
    </section>
  )
}

export function Steps() {
  return (
    <Band id="how" tinted title="One order, start to finish" sub="Follow a plate of misal from the first scan to your evening totals.">
      <ol className="mt-8 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map(([tone, icon, title, text]) => (
          <li key={title} className="flex gap-4 sm:block">
            <ToneShape tone={tone} icon={icon} className="h-16 w-16" />
            <div><h3 className="font-heading text-xl font-semibold leading-[26px] sm:mt-3.5">{title}</h3><p className="mt-1 text-ink-2">{text}</p></div>
          </li>
        ))}
      </ol>
    </Band>
  )
}

export function TheName() {
  return (
    <Band title="Why the name?" sub="In a pangat, guests sit in a row and food arrives in turn, warm, before anyone asks. We built the software for that feeling.">
      <p lang="mr" className="mt-4 font-heading text-[72px] font-bold leading-[96px] text-leaf">पंगत</p>
    </Band>
  )
}

export function TryIt({ onOpenPilot, onOpenDemo }: { onOpenPilot: () => void; onOpenDemo: () => void }) {
  return (
    <Band title="Try it with your own menu" sub="We help you set up. 14 days free, no card.">
      <div className="mt-6 flex flex-wrap gap-2.5">
        <Button size="lg" onClick={onOpenPilot}>Start 14 days free</Button>
        <Button size="lg" variant="secondary" onClick={onOpenDemo}>Try it as a guest</Button>
      </div>
    </Band>
  )
}
