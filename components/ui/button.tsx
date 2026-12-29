import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border text-center text-sm font-semibold transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/35 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4.5",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground hover:bg-accent-foreground",
        outline: "border-input bg-card text-foreground hover:bg-muted aria-expanded:bg-muted",
        secondary: "border-transparent bg-accent text-accent-foreground hover:bg-accent/70",
        ghost: "border-transparent text-foreground hover:bg-muted aria-expanded:bg-muted",
        destructive: "border-destructive/25 bg-card text-destructive hover:bg-destructive/8 focus-visible:ring-destructive/30",
        link: "border-transparent text-primary underline-offset-4 hover:underline",
      },
      // Tall enough to tap on a phone.
      size: {
        default: "min-h-11 px-4.5 py-2",
        sm: "min-h-10 px-3.5 py-1.5",
        lg: "min-h-12 px-6 py-2.5 text-base",
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return <ButtonPrimitive data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
