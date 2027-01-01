import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-[15px] font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-leaf focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:bg-surface-high disabled:text-ink-2 disabled:opacity-80 select-none cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-leaf text-on-leaf",
        destructive: "bg-kokum text-on-kokum",
        outline: "bg-transparent text-leaf hover:bg-surface-mid",
        secondary: "bg-mist text-on-mist hover:brightness-95",
        ghost: "text-leaf hover:bg-surface-mid",
        link: "text-leaf underline-offset-4 hover:underline p-0 h-auto",
        emerald: "bg-leaf text-on-leaf",
        amber: "bg-haldi text-on-haldi",
      },
      size: {
        default: "min-h-11 px-5 py-2",
        sm: "min-h-9 px-3.5 py-1.5 text-sm",
        lg: "min-h-14 px-7 py-3 text-[17px]",
        icon: "h-11 w-11 p-0",
        "icon-sm": "h-9 w-9 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

// eslint-disable-next-line react-refresh/only-export-components
export { Button, buttonVariants }
