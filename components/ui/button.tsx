"use client";

import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-soft hover:bg-primary-hover active:scale-[0.99]",
        gradient:
          "bg-promo-gradient text-promo-foreground shadow-soft hover:opacity-95 active:scale-[0.99]",
        destructive:
          "border border-input bg-card text-destructive hover:bg-primary-soft/50 dark:border-coral-fill dark:bg-coral-fill dark:text-coral-fill-foreground dark:hover:opacity-90",
        outline:
          "border border-input bg-card text-foreground hover:bg-muted",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost:
          "text-foreground hover:bg-primary-soft/40 hover:text-coral dark:hover:text-foreground",
        link:
          "rounded-md text-foreground underline-offset-4 hover:text-coral hover:underline dark:hover:text-muted-foreground",
      },
      size: {
        default: "h-10 px-5 py-2",
        sm: "min-h-10 px-3.5 text-xs sm:min-h-9 sm:h-9",
        lg: "h-12 px-6",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
