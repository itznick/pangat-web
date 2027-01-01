import { BellRing, Check } from "lucide-react"
import { DishPlate } from "@/components/food/DishPlate"
import { Button } from "@/components/ui/button"
import { KnownStatus, ORDER_STATUS, ToneShape } from "@/components/ui/status"

const ORDER = [["Misal Pav", "Less spicy", 1, 120], ["Masala Chai", "No sugar", 2, 30]] as const

export function Hero({ onOpenPilot, onOpenDemo }: { onOpenPilot: () => void; onOpenDemo: () => void }) {
  return (
    <section className="mx-auto grid grid-cols-1 max-w-[1280px] items-center gap-10 px-4 pb-14 pt-4 sm:px-8 sm:pb-20 sm:pt-10 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
      <div>
        <h1 className="font-heading text-[46px] font-bold leading-[46px] tracking-[-0.025em] [text-wrap:balance] sm:text-[60px] sm:leading-[60px] xl:text-[72px] xl:leading-[70px]">Served in turn. Nobody waits.</h1>
        <p className="mt-5 max-w-[46ch] text-[17px] leading-[26px] text-ink-2 sm:text-[19px] sm:leading-[29px]">Guests scan the table, order from their seat, and your kitchen hears it at once. No app to install and no commission.</p>
        <div className="mt-7 flex flex-wrap gap-2.5">
          <Button size="lg" onClick={onOpenPilot}>Start 14 days free</Button>
          <Button size="lg" variant="secondary" onClick={onOpenDemo}>Try it as a guest</Button>
        </div>
        <p className="mt-4 text-[15px] text-ink-2">From ₹699 a month + GST. No card needed.</p>
      </div>

      <figure>
        <div className="grid gap-3.5">
          <div className="rounded-[32px] bg-surface-low p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="font-heading text-xl font-semibold leading-[26px]">Table T04</p>
              <KnownStatus of={ORDER_STATUS} status="PREPARING" />
            </div>
            <ul className="mt-3 divide-y divide-line">
              {ORDER.map(([name, note, n, price]) => (
                <li key={name} className="flex items-center gap-3.5 py-3 last:pb-0">
                  <DishPlate name={name} className="h-14 w-14" />
                  <div className="min-w-0 flex-1"><p className="font-semibold">{n} × {name}</p><p className="text-[15px] leading-5 text-ink-2">{note}</p></div>
                  <span className="font-semibold tabular-nums">₹{n * price}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div className="rounded-[28px] bg-haldi-soft p-5 text-on-haldi-soft">
              <ToneShape tone="turn" icon={BellRing} className="h-12 w-12" />
              <p className="mt-3 font-semibold">New order, T01</p>
              <p className="mt-0.5 text-[15px] leading-5">2 × Misal, less spicy</p>
            </div>
            <div className="rounded-[28px] bg-mist p-5 text-on-mist">
              <ToneShape tone="good" icon={Check} className="h-12 w-12" />
              <p className="mt-3 font-semibold">T02 has paid</p>
              <p className="mt-0.5 text-[15px] leading-5">₹147 by UPI</p>
            </div>
          </div>
        </div>
        <figcaption className="mt-3 text-sm text-ink-2">Sample data</figcaption>
      </figure>
    </section>
  )
}
