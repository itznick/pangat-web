import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold leading-5 select-none",
  {
    variants: {
      variant: {
        default: "bg-ink text-surface",
        secondary: "bg-surface-high text-ink",
        destructive: "bg-kokum-soft text-on-kokum-soft",
        outline: "bg-surface-mid text-ink",
        emerald: "bg-mist text-on-mist",
        amber: "bg-haldi-soft text-on-haldi-soft",
        subtle: "bg-ash-soft text-on-ash-soft",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export { Badge, badgeVariants }
