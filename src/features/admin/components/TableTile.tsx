import { TABLE_STATUS, TONE_SOFT, ToneShape } from "@/components/ui/status"
import { TimeAgo } from "@/components/TimeAgo"
import { inr } from "@/lib/money"
import { nameOf, placeOf } from "@/lib/tableName"
import { cn } from "@/lib/utils"
import type { Order, TableStatus } from "@/types/domain"

/** One table on the floor: its name, whose turn it is, and the bill so far. Without onOpen it is only a picture of the table. */
export function TableTile({ tableNumber, status, orders, onOpen }: { tableNumber: string; status: TableStatus; orders: Order[]; onOpen?: () => void }) {
  const s = TABLE_STATUS[status]
  const total = orders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0)
  const Tag = onOpen ? "button" : "div"
  return (
    <Tag
      {...(onOpen ? { type: "button" as const, onClick: onOpen } : {})}
      className={cn("flex min-h-[132px] w-full flex-col rounded-[20px] p-4 text-left", onOpen && "transition-[filter] hover:brightness-95", status === "VACANT" ? "bg-surface text-ink ring-[1.5px] ring-inset ring-line" : TONE_SOFT[s.tone])}
    >
      <span className="flex w-full items-start justify-between gap-2">
        <span className="min-w-0 break-words font-heading text-[28px] font-bold leading-8 tabular-nums">{nameOf(tableNumber)}</span>
        <ToneShape tone={s.tone} icon={s.icon} className="h-8 w-8" />
      </span>
      <span className="mt-auto pt-3 text-[15px] font-semibold leading-5">{s.label}</span>
      <span className="text-sm leading-5">{orders.length > 0 ? <>{inr(total)}. <TimeAgo value={orders[0].createdAt} /></> : placeOf(tableNumber)}</span>
    </Tag>
  )
}
