import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
const buttonVariants = cva(
  "btn inline-flex shrink-0 items-center justify-center whitespace-nowrap gap-2 rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "primary",
        outline: "outline-btn",
        ghost: "ghost",
        destructive: "danger",
      },
      size: {
        default: "h-9 px-3.5",
        icon: "size-8",
        sm: "h-8 px-3",
        xs: "size-7",
      },
    },
    defaultVariants: { variant: "outline", size: "default" },
  },
);
export function Button({
  variant,
  size,
  asChild,
  className,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      className={twMerge(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
