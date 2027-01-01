export interface ChangelogEntry {
  date: string
  title: string
  items: string[]
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: "1 January 2027",
    title: "A new look for Pangat",
    items: [
      "Every status has its own colour, shape and word, so you see at once what needs you",
      "Settings and Plan and billing are full pages, in plain words",
      "Bigger buttons and text on phones and tablets",
    ],
  },
  {
    date: "24 December 2026",
    title: "Codes for new orders",
    items: [
      "Guests confirm an order with a code sent to their email, so fake orders stop",
      "A table link works only for its own table",
    ],
  },
  {
    date: "13 November 2026",
    title: "Easier to run",
    items: [
      "Pause ordering, set opening hours and choose how guests can pay",
      "Print QR cards for one table or the whole floor",
      "Press Ctrl K to search any page or action",
    ],
  },
]
