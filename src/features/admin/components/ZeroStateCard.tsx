import { useNavigate } from 'react-router'
import { Plus, Store } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'

/** An account with no restaurant yet: one thing to do. */
export function ZeroStateCard({ onAddOutlet }: { onAddOutlet?: () => void }) {
  const navigate = useNavigate()
  return (
    <EmptyState
      tone="good"
      icon={Store}
      title="Set up your first restaurant"
      className="min-h-[60vh] justify-center"
      action={<Button size="lg" onClick={() => (onAddOutlet ? onAddOutlet() : navigate('/onboarding'))}><Plus className="h-5 w-5" /> Add your restaurant</Button>}
    >
      Add its name, tables and menu. You then get a QR card for each table, and orders start coming to your kitchen screen.
    </EmptyState>
  )
}
