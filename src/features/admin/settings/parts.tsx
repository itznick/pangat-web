import * as React from "react"
import { Input as BaseInput } from "@/components/ui/input"
import { Banner } from "@/components/ui/status"
import { Switch as Knob } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

export function Card({ title, desc, error, actions, children }: { title: string; desc?: string; error?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl bg-surface-low p-5 text-ink sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="font-heading text-xl font-semibold leading-[26px]">{title}</h2>
          {desc && <p className="mt-1 max-w-[62ch] text-[15px] leading-[22px] text-ink-2">{desc}</p>}
        </div>
        {actions}
      </div>
      {error && <Banner tone="stop" className="mt-4">{error}</Banner>}
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  )
}

/** The label wraps its control, so tapping the words also goes to the field */
export function Field({ label, hint, error, optional, children }: { label: string; hint?: string; error?: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[15px] font-semibold leading-5">{label}{optional && <span className="font-normal text-ink-2"> (optional)</span>}</span>
      {children}
      {error ? <span className="mt-1.5 block text-sm font-semibold leading-5 text-kokum">{error}</span> : hint ? <span className="mt-1.5 block max-w-[62ch] text-sm leading-5 text-ink-2">{hint}</span> : null}
    </label>
  )
}

export function Input({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return <BaseInput value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
}

/**
 * A number field that can hold a part-typed value such as "7." or an empty box while typing (the plain field turned "7." back into
 * 7, so 7.5% could never be entered, and an emptied box snapped back to 0). It reports the number; an empty box counts as 0.
 */
export function DecimalInput({ value, onValue, ...rest }: { value: number; onValue: (n: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [text, setText] = React.useState(String(value))
  const [seen, setSeen] = React.useState(value)
  if (seen !== value) {
    // the number changed from outside (a reset or a reload): show it, unless it is what the box already says
    setSeen(value)
    if ((text === "" || text === "." ? 0 : Number(text)) !== value) setText(String(value))
  }
  return (
    <Input
      value={text}
      inputMode="decimal"
      onChange={(v) => {
        const t = v.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1")
        setText(t)
        const n = t === "" || t === "." ? 0 : Number(t)
        setSeen(n)
        onValue(n)
      }}
      {...rest}
    />
  )
}

/** A switch with what it is called and what will happen, in words. Tapping anywhere on the row works. */
export function Switch({ checked, onChange, label, desc, tone }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc?: string; tone?: "good" | "warn" }) {
  const id = React.useId()
  return (
    <div className={cn("flex cursor-pointer items-start justify-between gap-5", tone === "warn" && "rounded-[20px] bg-haldi-soft p-4 text-on-haldi-soft")} onClick={(e) => { if (!(e.target as HTMLElement).closest("button")) onChange(!checked) }}>
      <span className="min-w-0">
        <span id={`${id}-l`} className="block text-base font-semibold leading-6">{label}</span>
        {desc && <span id={`${id}-d`} className={cn("mt-0.5 block max-w-[62ch] text-[15px] leading-[22px]", tone !== "warn" && "text-ink-2")}>{desc}</span>}
      </span>
      <Knob checked={checked} onCheckedChange={onChange} aria-label={label} aria-describedby={desc ? `${id}-d` : undefined} />
    </div>
  )
}
