import * as React from "react"
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cn } from "cn"

function Tabs({
  className,
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex min-h-0 flex-1 flex-col", className)}
      {...props}
    />
  )
}

function TabsList({
  className,
  ...props
}: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "flex h-10 shrink-0 items-center gap-5 overflow-x-auto border-b border-neutral-200 px-4 dark:border-neutral-800",
        className
      )}
      {...props}
    />
  )
}

function TabsTrigger({
  className,
  ...props
}: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "flex h-full shrink-0 cursor-pointer items-center border-b-2 border-transparent px-0.5 text-[13px] font-medium whitespace-nowrap text-neutral-600 transition-colors outline-none hover:text-neutral-950 focus-visible:ring-2 focus-visible:ring-[#0a4c95]/40 data-active:border-[#0a4c95] data-active:font-semibold data-active:text-[#0a4c95] dark:text-neutral-400 dark:hover:text-neutral-50 dark:focus-visible:ring-blue-500/40 dark:data-active:border-blue-500 dark:data-active:text-blue-400",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({
  className,
  ...props
}: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex min-h-0 flex-1 flex-col outline-none [&[hidden]]:hidden", className)}
      {...props}
    />
  )
}

export { Tabs, TabsContent, TabsList, TabsTrigger }
