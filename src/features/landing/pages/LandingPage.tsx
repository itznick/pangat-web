import * as React from "react"
import { Navbar } from "../components/Navbar"
import { Hero } from "../components/Hero"
import { Steps, TheName, TryIt } from "../components/Sections"
import { Pricing, type PilotIntent } from "../components/Pricing"
import { Footer } from "../components/Footer"
const PilotModal = React.lazy(() => import("../components/PilotModal").then((m) => ({ default: m.PilotModal })))
const LiveDemoModal = React.lazy(() => import("../components/LiveDemoModal").then((m) => ({ default: m.LiveDemoModal })))

export function LandingPage() {
  // A link with ?demo=true or #book-demo opens the form straight away
  const [pilotModalOpen, setPilotModalOpen] = React.useState(
    () => typeof window !== "undefined" && (window.location.search.includes("demo=true") || window.location.hash === "#book-demo"),
  )
  const [pilotIntent, setPilotIntent] = React.useState<PilotIntent | undefined>(undefined)
  const [demoModalOpen, setDemoModalOpen] = React.useState(false)

  const openPilot = React.useCallback((intent?: PilotIntent) => { setPilotIntent(intent); setPilotModalOpen(true) }, [])
  const openDemo = React.useCallback(() => setDemoModalOpen(true), [])

  return (
    <div className="min-h-dvh overflow-x-clip bg-surface text-ink">
      <Navbar onOpenPilot={() => openPilot()} />
      <main>
        <Hero onOpenPilot={() => openPilot({ kind: "trial" })} onOpenDemo={openDemo} />
        <Steps />
        <TheName />
        <Pricing onOpenPilot={openPilot} />
        <TryIt onOpenPilot={() => openPilot({ kind: "trial" })} onOpenDemo={openDemo} />
      </main>
      <Footer />
      <React.Suspense fallback={null}>
        {pilotModalOpen && <PilotModal isOpen onClose={() => setPilotModalOpen(false)} intent={pilotIntent} />}
        {demoModalOpen && <LiveDemoModal isOpen onClose={() => setDemoModalOpen(false)} onClaimPilot={() => openPilot({ kind: "trial" })} />}
      </React.Suspense>
    </div>
  )
}
