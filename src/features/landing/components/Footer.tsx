import { Link } from "react-router"

export function Footer() {
  const link = "inline-flex min-h-11 items-center font-semibold text-leaf underline-offset-4 hover:underline"
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-6 px-4 py-6 text-[15px] sm:px-8">
        <span className="mr-auto text-ink-2">© {new Date().getFullYear()} Pangat Technologies</span>
        <Link to="/privacy" className={link}>Privacy</Link>
        <Link to="/terms" className={link}>Terms</Link>
        <Link to="/login" className={link}>Sign in</Link>
      </div>
    </footer>
  )
}
