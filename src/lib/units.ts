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
