/** The table's name as staff say it: a bare number gets its T. */
export const nameOf = (n: string) => (/^\d+$/.test(n) ? `T${n}` : n)
/** Outdoor tables are named OD01, OD02 … */
export const placeOf = (n: string) => (nameOf(n).toUpperCase().startsWith("OD") ? "Outdoor" : "Indoor")
