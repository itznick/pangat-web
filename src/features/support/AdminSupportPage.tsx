import * as React from "react"
import { ArrowLeft, ChevronRight, LifeBuoy, Loader2, Plus, Send } from "lucide-react"
import { PageHeader, PageShell } from "@/components/console/PageHeader"
import { Button } from "@/components/ui/button"
import { FilterChips } from "@/components/ui/chips"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EmptyState } from "@/components/ui/empty"
import { Field, selectClass } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Banner, StatusBadge, type StatusTone } from "@/components/ui/status"
import { merchant, type Row } from "@/features/super-admin/api"
import { ago, dateTime, titleCase } from "@/features/super-admin/format"
import { useFetch } from "@/features/super-admin/hooks"
import { useAction } from "@/features/super-admin/ui/kit"
import { cn } from "@/lib/utils"

const TICKET: Record<string, [StatusTone, string]> = {
  OPEN: ["turn", "Waiting for Pangat"],
  IN_PROGRESS: ["hand", "Pangat is on it"],
  WAITING: ["care", "Waiting for you"],
  RESOLVED: ["good", "Solved"],
  CLOSED: ["quiet", "Closed"],
}
const TicketStatus = ({ status }: { status: string }) => {
  const [tone, label] = TICKET[status] ?? ["quiet", titleCase(status)]
  return <StatusBadge tone={tone as StatusTone}>{label}</StatusBadge>
}
const KIND: Record<string, string> = { SUPPORT: "I need help", BUG: "Something is broken", COMPLAINT: "A complaint", BILLING: "A bill", FEATURE_REQUEST: "An idea" }
const URGENCY: Record<string, string> = { LOW: "It can wait", MEDIUM: "In a day or two", HIGH: "Today, please", URGENT: "Now, guests are affected" }

/** The restaurant's help desk: ask the Pangat team, follow what happens and reply, all in one place. */
export function AdminSupportPage() {
  const tickets = useFetch(() => merchant.myTickets(), [])
  const meta = useFetch(() => merchant.supportMeta(), [])
  const [asking, setAsking] = React.useState(false)
  const [open, setOpen] = React.useState<string | null>(null)
  const ask = <Button onClick={() => setAsking(true)}><Plus className="h-5 w-5" /> Ask for help</Button>
  const rows = tickets.data
  return (
    <PageShell>
      <PageHeader title="Help" sub="Ask the Pangat team, and see the answer here." actions={!open && rows && rows.length > 0 && ask} />
      <div className="w-full max-w-4xl flex-1 p-4 sm:px-6">
        {open ? (
          <Thread key={open} id={open} onBack={() => setOpen(null)} onChanged={tickets.reload} />
        ) : tickets.error && !rows ? (
          <section className="rounded-3xl bg-surface-low"><EmptyState tone="stop" title="Your requests could not be loaded" action={<Button onClick={tickets.reload}>Try again</Button>}>{tickets.error}</EmptyState></section>
        ) : !rows ? (
          <div role="status" aria-label="Loading your requests" className="h-64 animate-pulse rounded-3xl bg-surface-mid" />
        ) : rows.length === 0 ? (
          <section className="rounded-3xl bg-surface-low"><EmptyState icon={LifeBuoy} title="No requests yet" action={ask}>Stuck, or something looks wrong? Tell us.</EmptyState></section>
        ) : (
          <ul className="overflow-hidden rounded-3xl bg-surface-low py-2">
            {rows.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => setOpen(t.id)} className="flex w-full items-center gap-4 px-5 py-3.5 text-left hover:bg-surface-mid sm:px-6">
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                    <span className="min-w-0 flex-1 basis-52">
                      <span className="block break-words text-base font-semibold leading-6">{t.subject}</span>
                      <span className="block text-sm leading-5 text-ink-2">Request {t.number}, updated {ago(t.updated_at)}</span>
                    </span>
                    <TicketStatus status={t.status} />
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-ink-2" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {asking && <Ask kinds={meta.data?.categories ?? ["SUPPORT"]} urgencies={meta.data?.priorities ?? ["MEDIUM"]} onClose={() => setAsking(false)} onSent={() => { setAsking(false); tickets.reload() }} />}
    </PageShell>
  )
}

function Ask({ kinds, urgencies, onClose, onSent }: { kinds: string[]; urgencies: string[]; onClose: () => void; onSent: () => void }) {
  const [f, setF] = React.useState({ category: "SUPPORT", priority: "MEDIUM", subject: "", description: "" })
  const { busy, run } = useAction()
  const ready = f.subject.trim().length >= 3 && f.description.trim().length >= 3
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ask for help</DialogTitle>
          <DialogDescription>The more you tell us, the faster we can help.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (ready && (await run(() => merchant.createTicket(f), "Sent to Pangat. The answer will appear here."))) onSent() }}>
          <FilterChips label="What is it about?" value={f.category} onChange={(category) => setF({ ...f, category })} chips={kinds.map((c) => ({ value: c, label: KIND[c] ?? titleCase(c) }))} />
          <Field label="In a few words" htmlFor="ask-subject"><Input id="ask-subject" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} maxLength={200} placeholder="Kitchen screen does not chime" /></Field>
          <Field label="What happened?" htmlFor="ask-details"><textarea id="ask-details" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={5000} rows={4} className="w-full resize-none" placeholder="What did you do, and what did you see? Add the table or order number if you can." /></Field>
          <Field label="How soon do you need us?" htmlFor="ask-urgency">
            <select id="ask-urgency" className={selectClass} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{urgencies.map((c) => <option key={c} value={c}>{URGENCY[c] ?? titleCase(c)}</option>)}</select>
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Not now</Button>
            <Button type="submit" disabled={busy || !ready}>{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />} Send to Pangat</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Thread({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const t = useFetch(() => merchant.ticket(id), [id])
  const [text, setText] = React.useState("")
  const { busy, run } = useAction()
  const tk = t.data?.ticket
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (text.trim() && (await run(() => merchant.reply(id, text), "Sent"))) {
      setText("")
      t.reload()
      onChanged()
    }
  }
  return (
    <>
      <Button variant="ghost" onClick={onBack} className="-ml-4 mb-2"><ArrowLeft className="h-5 w-5" /> All requests</Button>
      {t.error && !tk ? (
        <section className="rounded-3xl bg-surface-low"><EmptyState tone="stop" title="This request could not be opened" action={<Button onClick={t.reload}>Try again</Button>}>{t.error}</EmptyState></section>
      ) : !tk ? (
        <div role="status" aria-label="Loading the request" className="h-64 animate-pulse rounded-3xl bg-surface-mid" />
      ) : (
        <section className="rounded-3xl bg-surface-low p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 basis-52">
              <h2 className="break-words font-heading text-xl font-semibold leading-[26px]">{tk.subject}</h2>
              <p className="text-sm leading-5 text-ink-2">Request {tk.number}. {KIND[tk.category] ?? titleCase(tk.category)}.</p>
            </div>
            <TicketStatus status={tk.status} />
          </div>
          <ol className="mt-5 space-y-3">
            {t.data!.events.map((e: Row, i: number) => {
              const mine = e.author_kind === "MERCHANT"
              return (
                <li key={i} className={cn("w-fit max-w-[88%] px-[18px] py-3.5", mine ? "ml-auto rounded-[20px] rounded-br-md bg-mist text-on-mist" : "rounded-[20px] rounded-bl-md bg-surface-high")}>
                  <p className="text-sm leading-5"><b className="font-semibold">{mine ? "You" : "Pangat team"}</b>, <time title={dateTime(e.created_at)}>{ago(e.created_at)}</time></p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-base leading-6">{e.body}</p>
                </li>
              )
            })}
          </ol>
          {tk.resolution && <Banner tone="good" title="How it was solved" className="mt-4">{tk.resolution}</Banner>}
          {tk.status === "CLOSED" ? (
            <p className="mt-5 text-[15px] text-ink-2">This request is closed. Ask again if you need more help.</p>
          ) : (
            <form className="mt-5 space-y-3" onSubmit={send}>
              <Field label={tk.status === "RESOLVED" ? "Not solved? Write back to open it again" : "Your reply"} htmlFor="reply"><textarea id="reply" value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} rows={3} className="w-full resize-none" /></Field>
              <Button type="submit" disabled={busy || !text.trim()}>{busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />} Send</Button>
            </form>
          )}
        </section>
      )}
    </>
  )
}
