import type { UnitOfMeasure } from "@/types/domain"

/**
 * Units a recipe line may use for an ingredient kept in `unit` (T-111): the server converts only mass (KG and GRAM) and
 * volume (LITRE and ML), and counts (PIECE, PACKET) only as themselves, so the list offers nothing it would refuse on save.
 */
export function compatibleUnits(unit: UnitOfMeasure | string | undefined | null): UnitOfMeasure[] {
  switch (unit) {
    case "KG": case "GRAM": return ["KG", "GRAM"]
    case "LITRE": case "ML": return ["LITRE", "ML"]
    case "PIECE": return ["PIECE"]
    case "PACKET": return ["PACKET"]
    default: return ["KG", "GRAM", "LITRE", "ML", "PIECE", "PACKET"]
  }
}

const UNIT: Record<UnitOfMeasure, [one: string, many: string]> = {
  KG: ["kg", "kg"], GRAM: ["g", "g"], LITRE: ["litre", "litres"], ML: ["ml", "ml"], PIECE: ["piece", "pieces"], PACKET: ["packet", "packets"],
}
/** "1 piece", "30 pieces", "0.5 kg": an amount in the words people use */
export const amount = (n: number | string, unit?: UnitOfMeasure | string | null) => `${Number(n)} ${unitName(unit, Number(n))}`.trim()
export const unitName = (unit?: UnitOfMeasure | string | null, n = 1) => {
  const u = UNIT[unit as UnitOfMeasure]
  return u ? u[Math.abs(n) === 1 || (Math.abs(n) > 0 && Math.abs(n) < 1) ? 0 : 1] : (unit ?? "")
}
