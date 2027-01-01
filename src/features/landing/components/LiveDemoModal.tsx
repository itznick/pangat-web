import * as React from "react"
import { BellRing, CookingPot, Volume2 } from "lucide-react"
import { DishPlate } from "@/components/food/DishPlate"
import { Button } from "@/components/ui/button"
import { CloseButton } from "@/components/ui/close-button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { KnownStatus, ORDER_STATUS, ToneShape } from "@/components/ui/status"
import { Stepper } from "@/components/ui/stepper"
import { inr } from "@/lib/money"
import { playKitchenChime } from "@/lib/sound"

const DISHES = [["Misal Pav", "Sprouts, farsan, two pavs", 120], ["Masala Chai", "Ginger and cardamom", 30], ["Kanda Poha", "Peanuts and lemon", 60]] as const
const NEXT = { RECEIVED: ["PREPARING", "Start cooking"], PREPARING: ["READY", "Mark ready"], READY: [null, ""] } as const

/** Order as a guest on one side and watch it reach the kitchen on the other. Nothing leaves the page. */
export function LiveDemoModal({ isOpen, onClose, onClaimPilot }: { isOpen: boolean; onClose: () => void; onClaimPilot: () => void }) {
  const [cart, setCart] = React.useState<number[]>([1, 0, 0])
  const [ticket, setTicket] = React.useState<{ items: number[]; status: keyof typeof NEXT } | null>(null)
  const total = cart.reduce((sum, n, i) => sum + n * DISHES[i][2], 0) * 1.05
  const change = (i: number, by: number) => setCart(cart.map((n, k) => (k === i ? n + by : n)))
  const send = () => { playKitchenChime(); setTicket({ items: cart, status: "RECEIVED" }) }
  const [next, nextLabel] = ticket ? NEXT[ticket.status] : [null, ""]

  return (
    <Dialog wide open={isOpen} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent>
        <div className="flex items-start justify-between gap-3"><DialogTitle>Try it as a guest</DialogTitle><CloseButton onClick={onClose} /></div>
        <DialogDescription>Place an order and watch it reach the kitchen. Nothing real is sent.</DialogDescription>
        <div className="mt-5 grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <section aria-label="Guest" className="flex flex-col rounded-[20px] bg-surface-mid p-4">
            <h3 className="font-heading text-xl font-semibold leading-[26px]">Your phone</h3>
            <ul className="mt-1 flex-1 divide-y divide-line">
              {DISHES.map(([name, what, price], i) => (
                <li key={name} className="flex flex-wrap items-center gap-3 py-3">
                  <DishPlate name={name} className="h-14 w-14" />
                  <div className="min-w-[7rem] flex-1"><p className="font-semibold">{name}</p><p className="text-sm leading-5 text-ink-2">{what}</p><p className="text-[15px] font-semibold tabular-nums">{inr(price)}</p></div>
                  {cart[i] ? <Stepper value={cart[i]} onLess={() => change(i, -1)} onMore={() => change(i, 1)} moreDisabled={cart[i] > 8} lessLabel={`One less ${name}`} moreLabel={`One more ${name}`} /> : <Button variant="secondary" aria-label={`Add ${name}`} onClick={() => change(i, 1)}>Add</Button>}
                </li>
              ))}
            </ul>
            <Button size="lg" className="mt-2 w-full" disabled={!total} onClick={send}>{total ? <>Send {inr(total)} to the kitchen</> : "Add a dish first"}</Button>
          </section>

          <section aria-label="Kitchen" aria-live="polite" className="flex flex-col rounded-[20px] bg-surface-mid p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading text-xl font-semibold leading-[26px]">Kitchen</h3>
              <Button variant="ghost" className="-mr-3 px-3" onClick={() => playKitchenChime()}><Volume2 className="h-5 w-5" /> Play the chime</Button>
            </div>
            {ticket ? (
              <div className="mt-3 rounded-[20px] bg-surface-low p-4">
                <div className="flex items-center justify-between gap-2"><p className="font-heading text-2xl font-bold leading-[30px]">You</p><KnownStatus of={ORDER_STATUS} status={ticket.status} /></div>
                <ul className="mt-3 space-y-1.5 text-lg font-semibold leading-6">{ticket.items.map((n, i) => n > 0 && <li key={i}><span className="tabular-nums">{n}</span> × {DISHES[i][0]}</li>)}</ul>
                {next ? <Button variant="secondary" size="lg" className="mt-4 w-full" onClick={() => setTicket({ ...ticket, status: next })}>{nextLabel}</Button> : <p className="mt-4 text-[15px] leading-[22px] text-ink-2">The guest sees this on their phone at once.</p>}
              </div>
            ) : (
              <div className="grid flex-1 place-content-center justify-items-center gap-2 py-10 text-center">
                <ToneShape tone="quiet" icon={CookingPot} className="h-14 w-14" />
                <p className="font-semibold">No orders yet</p>
                <p className="text-[15px] leading-5 text-ink-2">Send one from the phone. Keep your sound on.</p>
              </div>
            )}
          </section>
        </div>
        {ticket?.status === "READY" && (
          <div className="mt-3.5 flex flex-wrap items-center gap-3 rounded-[20px] bg-mist p-4 text-on-mist">
            <ToneShape tone="good" icon={BellRing} className="h-9 w-9" />
            <p className="min-w-[12rem] flex-1 font-semibold">That is the whole flow. Try it with your own menu.</p>
            <Button onClick={() => { onClose(); onClaimPilot() }}>Start 14 days free</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
