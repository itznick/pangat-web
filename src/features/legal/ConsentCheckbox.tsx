import { Link } from 'react-router'

/** The tick people give before we collect their details. The same words are stored by version on the server. */
export function ConsentCheckbox({ checked, onChange, purpose }: { checked: boolean; onChange: (v: boolean) => void; purpose: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm leading-5 text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-leaf" />
      <span>
        I have read the{' '}
        <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-semibold text-leaf underline underline-offset-2">Privacy Notice</Link>{' '}
        and agree that my details are used {purpose}. I can withdraw this any time.
      </span>
    </label>
  )
}
