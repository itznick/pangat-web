import * as React from "react"
import { cn } from "@/lib/utils"

/** A label, the control inside it, and one line of help or what is wrong. */
export function Field({ label, optional, hint, error, htmlFor, children, className }: { label: React.ReactNode; optional?: boolean; hint?: React.ReactNode; error?: React.ReactNode; htmlFor?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[15px] font-semibold leading-5 text-ink">
        {label}{optional && <span className="font-normal text-ink-2"> (optional)</span>}
      </label>
      {children}
      {error ? <p role="alert" className="mt-1.5 text-sm font-semibold leading-5 text-kokum">{error}</p> : hint ? <p className="mt-1.5 text-sm leading-5 text-ink-2">{hint}</p> : null}
    </div>
  )
}

/** The look of a plain <select>, the same height as a text field */
export const selectClass = "h-12 w-full cursor-pointer rounded-[14px] bg-surface-high px-4 text-base text-ink outline-none"
