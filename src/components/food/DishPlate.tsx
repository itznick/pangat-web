import { cn } from "@/lib/utils"
import { pictureFor } from "./picture"

const BISCUIT = "M24.0 0.5L25.5 0.7L27.0 1.3L28.3 2.2L29.6 3.1L30.8 3.9L32.1 4.6L33.4 5.0L34.8 5.2L36.4 5.5L37.9 5.8L39.4 6.5L40.6 7.4L41.5 8.6L42.2 10.1L42.5 11.6L42.8 13.2L43.0 14.6L43.4 15.9L44.1 17.2L44.9 18.4L45.8 19.7L46.7 21.0L47.3 22.5L47.5 24.0L47.3 25.5L46.7 27.0L45.8 28.3L44.9 29.6L44.1 30.8L43.4 32.1L43.0 33.4L42.8 34.8L42.5 36.4L42.2 37.9L41.5 39.4L40.6 40.6L39.4 41.5L37.9 42.2L36.4 42.5L34.8 42.8L33.4 43.0L32.1 43.4L30.8 44.1L29.6 44.9L28.3 45.8L27.0 46.7L25.5 47.3L24.0 47.5L22.5 47.3L21.0 46.7L19.7 45.8L18.4 44.9L17.2 44.1L15.9 43.4L14.6 43.0L13.2 42.8L11.6 42.5L10.1 42.2L8.6 41.5L7.4 40.6L6.5 39.4L5.8 37.9L5.5 36.4L5.2 34.8L5.0 33.4L4.6 32.1L3.9 30.8L3.1 29.6L2.2 28.3L1.3 27.0L0.7 25.5L0.5 24.0L0.7 22.5L1.3 21.0L2.2 19.7L3.1 18.4L3.9 17.2L4.6 15.9L5.0 14.6L5.2 13.2L5.5 11.6L5.8 10.1L6.5 8.6L7.4 7.4L8.6 6.5L10.1 5.8L11.6 5.5L13.2 5.2L14.6 5.0L15.9 4.6L17.2 3.9L18.4 3.1L19.7 2.2L21.0 1.3L22.5 0.7L24.0 0.5Z"
const BITS: [number, number][] = [[30, 28], [52, 30], [38, 50], [56, 48], [44, 38], [26, 42], [48, 60]]

/** A drawn steel plate for a dish. Decorative: the dish name is always written beside it. */
export function DishPlate({ name, className }: { name: string; className?: string }) {
  const { shape, colours: [main, second, garnish] } = pictureFor(name)
  return (
    <svg viewBox="0 0 84 84" aria-hidden className={cn("h-[72px] w-[72px] shrink-0", className)}>
      <circle cx="42" cy="42" r="41" fill="#CDD6D0" />
      <circle cx="42" cy="42" r="36" fill="#E9EFEA" />
      {shape === "bun" && <>
        <ellipse cx="42" cy="50" rx="25" ry="10" fill={second} />
        <path d="M17 45a25 20 0 0 1 50 0Z" fill={main} />
        <rect x="19" y="44" width="46" height="5" rx="2.5" fill={garnish} />
      </>}
      {shape === "cup" && <>
        <circle cx="42" cy="42" r="23" fill="#F7FAF7" />
        <circle cx="42" cy="42" r="19" fill={main} />
        <path d="M28 38a16 16 0 0 1 20-9" stroke={garnish} strokeWidth="3" strokeLinecap="round" fill="none" />
      </>}
      {shape === "rounds" && <>
        <circle cx="33" cy="42" r="15" fill={main} />
        <circle cx="54" cy="46" r="13" fill={second} />
        <path d="M40 60q10 6 18 0" stroke={garnish} strokeWidth="4" strokeLinecap="round" fill="none" />
      </>}
      {shape === "fold" && <>
        <path d="M18 54a25 25 0 0 1 48 0Z" fill={main} />
        <path d="M24 54a19 19 0 0 1 36 0Z" fill={second} />
        <path d="M30 54a12 12 0 0 1 24 0Z" fill={garnish} />
      </>}
      {shape === "heap" && <>
        <path d={BISCUIT} transform="translate(16 16) scale(1.083)" fill={main} />
        {BITS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={(i % 3) + 2.4} fill={i % 2 ? garnish : second} />)}
      </>}
    </svg>
  )
}
