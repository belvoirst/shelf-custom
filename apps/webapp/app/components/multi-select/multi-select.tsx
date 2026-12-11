import React, { useCallback, useMemo, useState } from "react";
import omit from "lodash/omit";
import { InfoIcon } from "lucide-react";
import { ReactTags } from "react-tag-autocomplete";
import type { Tag } from "react-tag-autocomplete";
import { tw } from "~/utils/tw";
import { InnerLabel } from "../forms/inner-label";
import { Tooltip, TooltipContent, TooltipTrigger } from "../shared/tooltip";
import When from "../when/when";

type MultiSelectProps<T> = {
  className?: string;
  items: T[];
  labelKey: keyof T;
  valueKey: keyof T;
  name: string;
  label?: string;
  defaultSelected?: T[];
  disabled?: boolean;
  error?: string;
  tooltip?: { title: string; content: string };
  placeholder?: string;
  hideLabel?: boolean;
  required?: boolean;
  /**
   * Called with the typed text on every change. Use it to search the server
   * when `items` is only a page of the full list.
   */
  onInputChange?: (value: string) => void;
  /** Text shown when no suggestion matches. Defaults to "No matching <label>". */
  noOptionsText?: string;
  /**
   * Creates an item from the typed text and resolves with it, to be selected.
   * When given, the list offers "Create <createNoun>: <text>" for text that
   * matches no suggestion. Reject with an Error whose message the field shows.
   */
  onCreate?: (text: string) => Promise<Tag>;
  /** What `onCreate` makes, for the create option ("tag"). */
  createNoun?: string;
};

/** Where an `onCreate` call stands, for the field's message under the box. */
type CreateStatus =
  | { state: "idle" }
  | { state: "creating"; text: string }
  | { state: "failed"; message: string };

export default function MultiSelect<T>({
  className,
  items,
  labelKey,
  valueKey,
  label = "items",
  name,
  defaultSelected,
  disabled,
  error,
  tooltip,
  placeholder,
  hideLabel = false,
  required = false,
  onInputChange,
  noOptionsText,
  onCreate,
  createNoun = "item",
}: MultiSelectProps<T>) {
  /* This is a workaround for the SSR issue with react-tag-autocomplete */
  if (typeof document === "undefined") {
    React.useLayoutEffect = React.useEffect;
  }

  const [selected, setSelected] = useState<Tag[]>(
    defaultSelected && defaultSelected?.length > 0
      ? defaultSelected.map((item) => ({
          label: item[labelKey] as string,
          value: item[valueKey] as string,
        }))
      : []
  );

  const suggestions = useMemo(
    () =>
      items.map((item) => ({
        label: item[labelKey] as string,
        value: item[valueKey] as string,
      })),
    [items, labelKey, valueKey]
  );

  const [createStatus, setCreateStatus] = useState<CreateStatus>({
    state: "idle",
  });

  /** Adds a tag unless one with the same value is already selected. */
  const select = useCallback((tag: Tag) => {
    setSelected((current) =>
      current.some((item) => item.value === tag.value)
        ? current
        : [...current, tag]
    );
  }, []);

  const onAdd = useCallback(
    (newTag: Tag) => {
      const isSuggestion = suggestions.some(
        (item) => item.value === newTag.value
      );
      if (isSuggestion || !onCreate) {
        select(newTag);
        return;
      }

      // The create option: the library hands over the typed text as both
      // label and value, so the item is made first and its real value kept.
      const text = newTag.label.trim();
      setCreateStatus({ state: "creating", text });
      onCreate(text).then(
        (created) => {
          select(created);
          setCreateStatus({ state: "idle" });
        },
        (cause: unknown) => {
          setCreateStatus({
            state: "failed",
            message:
              cause instanceof Error && cause.message
                ? cause.message
                : `Could not create the ${createNoun}.`,
          });
        }
      );
    },
    [suggestions, onCreate, select, createNoun]
  );

  /**
   * Offers the create option only for text that names nothing already in the
   * list or the selection, case ignored.
   */
  const canCreate = useCallback(
    (text: string) => {
      const typed = text.trim().toLowerCase();
      if (!typed) return false;
      return ![...suggestions, ...selected].some(
        (item) => item.label.trim().toLowerCase() === typed
      );
    },
    [suggestions, selected]
  );

  const onDelete = useCallback((tagIndex: number) => {
    setSelected((current) => current.filter((_, i) => i !== tagIndex));
  }, []);

  return (
    <>
      <input
        type="hidden"
        name={name}
        value={selected.map((tag) => tag.value).join(",")}
        disabled={disabled}
      />

      <div className={tw("flex min-w-48 flex-col", className)}>
        <div className="flex items-center justify-between">
          <InnerLabel hideLg={hideLabel} required={required}>
            {label}
          </InnerLabel>

          <When truthy={!!tooltip}>
            <Tooltip>
              <TooltipTrigger>
                <InfoIcon className="size-4 text-gray-500" />
              </TooltipTrigger>

              <TooltipContent className="max-w-xs">
                <h6>{tooltip?.title}</h6>
                <p className="text-sm text-gray-600">{tooltip?.content}</p>
              </TooltipContent>
            </Tooltip>
          </When>
        </div>

        <ReactTags
          isDisabled={disabled}
          labelText={`Select ${label}`}
          selected={selected}
          suggestions={suggestions}
          onAdd={onAdd}
          onDelete={onDelete}
          onInput={onInputChange}
          allowNew={!!onCreate}
          // With a create option, Enter picks the first match or creates
          // the typed name, without an arrow key first
          activateFirstOption={!!onCreate}
          newOptionText={`Create ${createNoun}: %value%`}
          onValidate={onCreate ? canCreate : undefined}
          noOptionsText={noOptionsText ?? `No matching ${label}`}
          placeholderText={placeholder}
          isInvalid={!!error}
          renderRoot={({ children, isDisabled }) => (
            <div
              className={tw(
                "relative w-full max-w-full rounded border border-gray-300 text-base text-gray-900 shadow outline-none placeholder:text-gray-900 focus:border-primary-300 focus:ring-0",
                isDisabled &&
                  "cursor-not-allowed border-gray-300 bg-gray-50 placeholder:text-gray-300",
                selected.length === 0 ? "px-3.5 py-2" : "px-3.5 py-1.5"
              )}
            >
              {children}
            </div>
          )}
          renderInput={({ ...props }) => (
            <input
              {...omit(props, ["inputWidth", "classNames"])}
              className="border-none bg-transparent p-0 text-base outline-none focus:outline-none focus:ring-0 disabled:placeholder:text-gray-300"
              disabled={disabled}
            />
          )}
        />

        <When truthy={!!error}>
          <p className="text-sm text-error-500">{error}</p>
        </When>
        {createStatus.state === "creating" ? (
          <p className="text-sm text-gray-600" role="status">
            Creating {createNoun} "{createStatus.text}"...
          </p>
        ) : null}
        {createStatus.state === "failed" ? (
          <p className="text-sm text-error-500" role="alert">
            {createStatus.message}
          </p>
        ) : null}
      </div>
    </>
  );
}
