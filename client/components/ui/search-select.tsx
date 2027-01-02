"use client"

/*
 * A dropdown you can type in (owner, 2026-12-10). Some people work 150 accounts,
 * and scrolling a plain dropdown to find one was slow. Typing filters the list;
 * the arrow still opens the whole list.
 */

import { Combobox } from "@base-ui/react/combobox"
import { RiArrowDownSLine, RiCheckLine } from "@remixicon/react"

import { cn } from "@/lib/utils"

export type SearchSelectItem = { value: string; label: string }

export function SearchSelect({
  id,
  items,
  value,
  onChange,
  placeholder,
  emptyText = "Nothing matches. Check the spelling.",
  disabled,
  className,
}: {
  id?: string
  items: SearchSelectItem[]
  /** The chosen item's value. An empty string picks the item whose value is "", if there is one. */
  value: string
  onChange: (value: string) => void
  placeholder?: string
  emptyText?: string
  disabled?: boolean
  className?: string
}) {
  const selected = items.find((item) => item.value === value) ?? null
  return (
    <Combobox.Root
      items={items}
      value={selected}
      onValueChange={(item: SearchSelectItem | null) => {
        if (item) onChange(item.value)
      }}
      itemToStringLabel={(item: SearchSelectItem) => item.label}
      isItemEqualToValue={(a: SearchSelectItem, b: SearchSelectItem) => a.value === b.value}
      disabled={disabled}
      openOnInputClick
    >
      <div className={cn("relative w-full", className)}>
        <Combobox.Input
          id={id}
          placeholder={placeholder}
          // Selects the text on focus, so typing replaces the chosen name at once.
          onFocus={(e) => e.currentTarget.select()}
          className="h-8 w-full rounded-md border border-input bg-transparent py-2 pr-8 pl-2 text-body transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <Combobox.Trigger
          aria-label="Show the whole list"
          className="absolute inset-y-0 right-0 flex w-8 pointer-coarse:w-11 items-center justify-center text-muted-foreground disabled:opacity-50"
        >
          <RiArrowDownSLine className="size-4" />
        </Combobox.Trigger>
      </div>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50">
          <Combobox.Popup className="max-h-72 w-(--anchor-width) min-w-36 overflow-y-auto rounded-md bg-popover p-1 text-popover-foreground shadow-lift ring-1 ring-foreground/10">
            <Combobox.Empty className="px-1.5 py-1 text-body text-muted-foreground empty:hidden">{emptyText}</Combobox.Empty>
            <Combobox.List>
              {(item: SearchSelectItem) => (
                <Combobox.Item
                  key={item.value || "__none__"}
                  value={item}
                  className="relative flex w-full cursor-default items-center rounded-md py-1.5 pr-8 pl-1.5 text-body outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  <span className="[overflow-wrap:anywhere]">{item.label}</span>
                  <Combobox.ItemIndicator className="absolute right-2 flex size-4 items-center justify-center">
                    <RiCheckLine className="size-4" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}
