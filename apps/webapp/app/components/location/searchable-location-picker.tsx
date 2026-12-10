/**
 * Searchable Location Picker
 *
 * A Popover with a search box over a list of locations the page has already
 * loaded, for forms that keep the chosen id in their own state (the Manage
 * placements rows) rather than in a named form field. Typing filters the
 * list by name; the list scrolls, so a workspace with many locations can
 * reach every one.
 *
 * Keyboard: the search box takes focus when the list opens, the arrow keys
 * move through the matches and Enter picks one (cmdk). Escape closes it.
 *
 * @see {@link file://../assets/manage-placements-form.tsx}
 * @see {@link file://./location-select.tsx} for the form-field picker that
 *   searches on the server
 */

import { useState } from "react";
import { ChevronDownIcon } from "@radix-ui/react-icons";
import {
  Popover,
  PopoverContent,
  PopoverPortal,
  PopoverTrigger,
} from "@radix-ui/react-popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "~/components/shared/command";
import { tw } from "~/utils/tw";

/** One location the picker offers. */
export type SearchableLocationOption = { id: string; name: string };

/** Props for {@link SearchableLocationPicker}. */
export type SearchableLocationPickerProps = {
  /** The locations to offer, in display order. */
  options: SearchableLocationOption[];
  /** The chosen location's id; empty string when none is chosen. */
  value: string;
  /** Called with the chosen location's id. */
  onChange: (id: string) => void;
  /** Accessible name of the trigger button. */
  ariaLabel: string;
  /** Words on the trigger while nothing is chosen. */
  placeholder?: string;
  disabled?: boolean;
  className?: string;
};

/**
 * The options whose name contains the search, case ignored, in their order.
 * Filtering here rather than with cmdk's fuzzy filter keeps matches to the
 * name: cmdk would also score each option's `value`, which is an id.
 *
 * @param options - The locations on offer
 * @param search - What the operator typed
 * @returns The matching options; all of them while the search is blank
 */
export function filterLocationsByName(
  options: SearchableLocationOption[],
  search: string
): SearchableLocationOption[] {
  const needle = search.trim().toLowerCase();
  if (!needle) return options;
  return options.filter((option) => option.name.toLowerCase().includes(needle));
}

/**
 * A button showing the chosen location that opens a searchable, scrolling
 * list of the given locations.
 *
 * @param props - See {@link SearchableLocationPickerProps}
 */
export function SearchableLocationPicker({
  options,
  value,
  onChange,
  ariaLabel,
  placeholder = "Select a location",
  disabled,
  className,
}: SearchableLocationPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const matches = filterLocationsByName(options, search);
  const selected = options.find((option) => option.id === value);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={tw(
            "flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-md border border-gray-300 bg-white px-2 text-left text-sm text-gray-900",
            "focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 disabled:opacity-50",
            className
          )}
        >
          <span className={tw("truncate", !selected && "text-gray-500")}>
            {selected?.name ?? placeholder}
          </span>
          <ChevronDownIcon className="shrink-0 text-gray-500" />
        </button>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          align="start"
          sideOffset={4}
          className="z-[100] w-[var(--radix-popover-trigger-width)] min-w-56 overflow-hidden rounded-md border border-gray-300 bg-white shadow-lg"
        >
          {/* The list is filtered by `filterLocationsByName`, not by cmdk. */}
          <Command shouldFilter={false}>
            <CommandInput
              value={search}
              onValueChange={setSearch}
              placeholder="Search locations..."
              className="h-10 text-sm"
            />
            <CommandList className="max-h-64 p-1">
              <CommandEmpty className="py-6">No location found.</CommandEmpty>
              {matches.map((option) => (
                <CommandItem
                  key={option.id}
                  // The id keeps two locations with the same name apart.
                  value={option.id}
                  onSelect={() => {
                    onChange(option.id);
                    setOpen(false);
                    setSearch("");
                  }}
                  className={tw(
                    option.id === value && "font-medium text-primary-700"
                  )}
                >
                  <span className="truncate">{option.name}</span>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </PopoverPortal>
    </Popover>
  );
}
