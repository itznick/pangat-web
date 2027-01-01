import { Lock } from "lucide-react"
import { useNavigate } from "react-router"
import { ApiError } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/empty"

/** True when an API error means "your plan / subscription does not allow this". */
export const isPlanError = (e: unknown): e is ApiError => e instanceof ApiError && e.status === 402

/** Friendly full-width explanation for a 402 (feature not in plan, or subscription lapsed). */
export function UpgradeNotice({ message, expired }: { message: string; expired?: boolean }) {
  const navigate = useNavigate()
  return (
    <div role="alert" className="p-4 sm:p-6">
      <section className="rounded-3xl bg-surface-low">
        <EmptyState tone={expired ? "care" : "quiet"} icon={Lock} title={expired ? "Your plan needs attention" : "This is not in your plan"} action={<Button onClick={() => navigate("/admin/subscription")}>See plans</Button>}>{message}</EmptyState>
      </section>
    </div>
  )
}
