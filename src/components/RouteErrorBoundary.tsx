import { useRouteError, isRouteErrorResponse, Link } from "react-router"
import { RefreshCw } from "lucide-react"
import { EmptyState } from "@/components/ui/empty"
import { Button, buttonVariants } from "@/components/ui/button"

/** A page's code could not be downloaded: no network, or this tab is older than the latest release. Chrome, Firefox and Safari wording. */
const CHUNK_FAILED = /dynamically imported module|Importing a module script failed|Unable to preload CSS/i

export function RouteErrorBoundary() {
  const error = useRouteError()

  let title = "Something went wrong"
  let message = "Please reload the page. If it happens again, ask a staff member or contact us."
  let stack: string | undefined

  if (isRouteErrorResponse(error)) {
    title = error.status === 404 ? "This page does not exist" : "Something went wrong"
    message = error.status === 404 ? "Check the link, or start again from the home page." : error.data?.message || message
  } else if (error instanceof Error && CHUNK_FAILED.test(error.message)) {
    title = "This page didn’t load"
    message = "Check your internet connection, then reload the page."
  } else if (error instanceof Error && import.meta.env.DEV) {
    message = error.message
    stack = error.stack
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-surface p-4 text-ink">
      <div className="w-full max-w-2xl">
        <EmptyState
          tone="stop"
          title={title}
          action={<>
            <Button onClick={() => window.location.reload()}><RefreshCw className="h-5 w-5" /> Reload</Button>
            <Link to="/" className={buttonVariants({ variant: "ghost" })}>Home</Link>
          </>}
        >
          {message}
        </EmptyState>
        {stack && <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-2xl bg-surface-high p-4 text-sm">{stack}</pre>}
      </div>
    </main>
  )
}
