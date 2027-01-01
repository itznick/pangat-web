import * as React from 'react'
import { Lock } from 'lucide-react'
import { ToneShape } from '@/components/ui/status'
import { usePerms } from './hooks'

/** Client-side courtesy: shows a clear message instead of a page of 403s. The API enforces the same rule on every call. */
export function PermGate({ perm, children }: { perm: string; children: React.ReactNode }) {
  const { can } = usePerms()
  if (can(perm)) return <>{children}</>
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <ToneShape tone="quiet" icon={Lock} className="mx-auto h-[72px] w-[72px]" />
      <h1 className="mt-4 font-heading text-[26px] font-semibold leading-8 text-ink">You cannot open this page</h1>
      <p className="mt-2 text-base text-ink-2">Your role does not include it. Ask a platform owner if you need it.</p>
    </div>
  )
}
