import * as React from "react"
import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"
import { Check } from "lucide-react"
import { cn } from "cn"

function Checkbox({
  className,
  ...props
}: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border border-neutral-300 bg-white text-white transition-colors outline-none focus-visible:border-[#0a4c95] focus-visible:ring-2 focus-visible:ring-[#0a4c95]/30 disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-[#0a4c95] data-checked:bg-[#0a4c95] dark:border-neutral-600 dark:bg-neutral-900 dark:focus-visible:border-blue-500 dark:focus-visible:ring-blue-500/30 dark:data-checked:border-blue-500 dark:data-checked:bg-blue-500",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="flex items-center justify-center text-current"
      >
        <Check className="h-3 w-3 stroke-[2.5]" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
