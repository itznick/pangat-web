import { pageTitle } from "@/lib/pageTitle"
import { useEffect } from "react"
import { RouterProvider } from "react-router"
import { router } from "@/routes"
import { Toaster, toast } from "@/components/ui/toast"
import { passwordGate, sessionGate, subscriptionGate, twoFactorGate } from "@/lib/api"
import { useAuthStore } from "@/stores/useAuthStore"
import { PlatformGateScreen } from "@/components/platform/PlatformGateScreen"

export default function App() {
  // Each page names its browser tab (a diner's menu puts the restaurant's name there once it has loaded)
  useEffect(() => {
    let shown = ""
    const name = (pathname: string) => {
      if (pathname === shown) return
      shown = pathname
      document.title = pageTitle(pathname)
    }
    name(window.location.pathname)
    return router.subscribe((s) => name(s.location.pathname))
  }, [])

  // An expired / revoked session (password changed elsewhere, account deactivated): sign out once and explain
  useEffect(() => {
    return sessionGate.on(() => {
      if (!useAuthStore.getState().token) return
      useAuthStore.getState().logout()
      toast.info("You were signed out. Please sign in again.")
      if (!window.location.pathname.startsWith("/login")) router.navigate("/login", { replace: true })
    })
  }, [])

  // A temporary password: only the "choose a new password" screen works until it is replaced
  useEffect(
    () =>
      passwordGate.on(() => {
        if (!window.location.pathname.startsWith("/change-password")) router.navigate("/change-password", { replace: true })
      }),
    []
  )

  // An administrator whose role requires two-factor can only use the set-up screen until it is on
  useEffect(
    () =>
      twoFactorGate.on(() => {
        if (!window.location.pathname.startsWith("/account/security")) router.navigate("/account/security", { replace: true })
      }),
    []
  )

  // A lapsed subscription / plan limit can come back from any call: say so once, in words
  useEffect(() => subscriptionGate.on((e) => toast.error(e.message)), [])

  return (
    <>
      <RouterProvider router={router} />
      <PlatformGateScreen />
      <Toaster />
    </>
  )
}
