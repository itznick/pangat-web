/** One or more keys to press, drawn as keycaps */
export function Keys({ keys }: { keys: string }) {
  return (
    <span className="flex shrink-0 gap-1">
      {keys.split(" ").map((k, i) => (
        <kbd key={i} className="min-w-7 rounded-lg bg-surface-high px-1.5 py-0.5 text-center font-sans text-sm leading-5 text-ink-2">{k}</kbd>
      ))}
    </span>
  )
}
