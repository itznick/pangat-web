import * as React from 'react'
import { Ban, LogOut, RefreshCw, Wrench } from 'lucide-react'
import { platformGate, type ApiError } from '@/lib/api'
import { useAuthStore } from '@/stores/useAuthStore'
import { Button } from '@/components/ui/button'
import { ToneShape } from '@/components/ui/status'

/**
 * Full-screen state when the platform team has suspended the restaurant account or switched on maintenance mode.
 * Triggered by the API's ACCOUNT_SUSPENDED / ACCOUNT_DEACTIVATED / MAINTENANCE_MODE responses.
 */
export function PlatformGateScreen() {
  const [gate, setGate] = React.useState<ApiError | null>(null)
  React.useEffect(() => platformGate.on((e) => setGate(e)), [])
  if (!gate) return null
  const maintenance = gate.code === 'MAINTENANCE_MODE'
  const Icon = maintenance ? Wrench : Ban
  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="pg-title" className="fixed inset-0 z-[100] flex items-center justify-center bg-surface p-6">
      <div className="max-w-md text-center">
        <ToneShape tone={maintenance ? 'care' : 'stop'} icon={Icon} className="mx-auto mb-5 h-20 w-20" />
        <h1 id="pg-title" className="font-heading text-[28px] font-semibold leading-[34px] text-ink">{maintenance ? 'Pangat is closed for a short while' : 'This account is switched off'}</h1>
        <p className="mt-2 text-base text-ink-2">{gate.message}</p>
        <div className="mt-6 flex justify-center gap-2">
          {maintenance && <Button onClick={() => window.location.reload()}><RefreshCw className="h-4 w-4" /> Try again</Button>}
          <Button variant="outline" onClick={() => { useAuthStore.getState().logout(); window.location.assign('/login') }}><LogOut className="h-4 w-4" /> Sign out</Button>
        </div>
      </div>
    </div>
  )
}
