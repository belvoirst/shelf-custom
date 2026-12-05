/**
 * Image source buttons: other ways to fill an image file field besides
 * picking a file.
 *
 * - Take photo: opens the device camera (phones and tablets; desktops show
 *   the normal file picker).
 * - From web address: the server downloads the image (see
 *   `api+/image-from-url.ts`) and it is handed over as if it were picked.
 * - Search Google Images: opens a Google Images search in a new tab for the
 *   given search term. The user copies an image address from there and
 *   pastes it into "From web address".
 *
 * Every source ends in `onFile`, so the image goes through the field's normal
 * validation and upload.
 *
 * @see {@link file://./image-file-field.tsx}
 */
import type { ChangeEvent, KeyboardEvent } from "react";
import { useId, useReducer, useRef } from "react";
import { Camera, Link2, Search } from "lucide-react";
import { useAutoFocus } from "~/hooks/use-auto-focus";
import { Button } from "../shared/button";

type UrlState = {
  open: boolean;
  url: string;
  loading: boolean;
  error: string | null;
};

type UrlAction =
  | { type: "toggle" }
  | { type: "edit"; url: string }
  | { type: "start" }
  | { type: "fail"; error: string }
  | { type: "done" };

function urlReducer(state: UrlState, action: UrlAction): UrlState {
  switch (action.type) {
    case "toggle":
      return { ...state, open: !state.open, error: null };
    case "edit":
      return { ...state, url: action.url, error: null };
    case "start":
      return { ...state, loading: true, error: null };
    case "fail":
      return { ...state, loading: false, error: action.error };
    case "done":
      return { open: false, url: "", loading: false, error: null };
  }
}

/**
 * Builds a file name for a downloaded image from its address and type.
 *
 * @param url - Address the image came from
 * @param type - MIME type the server returned
 */
function fileNameFor(url: string, type: string) {
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  let base = "web-image";
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop();
    if (last) base = last.replace(/\.[a-z0-9]+$/i, "").slice(0, 60) || base;
  } catch {
    // Keep the default name.
  }
  return `${base}.${ext}`;
}

type ImageSourceButtonsProps = {
  /** Receives the image to put in the field. */
  onFile: (file: File) => void;
  /** Returns the text to search Google Images for (e.g. the asset name). */
  getSearchTerm?: () => string;
  disabled?: boolean;
};

export function ImageSourceButtons({
  onFile,
  getSearchTerm,
  disabled,
}: ImageSourceButtonsProps) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const urlInputId = useId();
  const errorId = useId();
  const [state, dispatch] = useReducer(urlReducer, {
    open: false,
    url: "",
    loading: false,
    error: null,
  });
  const urlRef = useAutoFocus<HTMLInputElement>({ when: state.open });

  function handleCamera(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Clear it so the same photo can be taken again after a rejection.
    event.target.value = "";
    if (file) onFile(file);
  }

  async function fetchFromUrl() {
    const url = state.url.trim();
    if (!url || state.loading) return;
    dispatch({ type: "start" });
    try {
      const body = new FormData();
      body.set("url", url);
      const response = await fetch("/api/image-from-url", {
        method: "POST",
        body,
      });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.startsWith("image/")) {
        const json = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        dispatch({
          type: "fail",
          error:
            json?.error?.message ?? "Could not download that image.",
        });
        return;
      }
      const blob = await response.blob();
      onFile(new File([blob], fileNameFor(url, type), { type }));
      dispatch({ type: "done" });
    } catch {
      dispatch({ type: "fail", error: "Could not download that image." });
    }
  }

  function handleUrlKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter would otherwise submit the whole form.
    if (event.key === "Enter") {
      event.preventDefault();
      void fetchFromUrl();
    }
  }

  function openGoogle() {
    const term = getSearchTerm?.().trim() ?? "";
    const query = new URLSearchParams({ tbm: "isch", q: term });
    window.open(
      `https://www.google.com/search?${query.toString()}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  return (
    <div className="mb-2 flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleCamera}
        />
        <Button
          type="button"
          variant="secondary"
          size="xs"
          disabled={disabled}
          onClick={() => cameraRef.current?.click()}
        >
          <span className="flex items-center gap-1">
            <Camera className="size-4" aria-hidden="true" /> Take photo
          </span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          disabled={disabled}
          aria-expanded={state.open}
          onClick={() => dispatch({ type: "toggle" })}
        >
          <span className="flex items-center gap-1">
            <Link2 className="size-4" aria-hidden="true" /> From web address
          </span>
        </Button>
        {getSearchTerm ? (
          <Button
            type="button"
            variant="secondary"
            size="xs"
            disabled={disabled}
            onClick={openGoogle}
          >
            <span className="flex items-center gap-1">
              <Search className="size-4" aria-hidden="true" /> Search Google
              Images
            </span>
          </Button>
        ) : null}
      </div>

      {state.open ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={urlInputId} className="text-xs text-gray-600">
            Image address (right-click an image and choose "Copy image
            address")
          </label>
          <div className="flex gap-2">
            {/* No `name`: this box is never submitted with the form. */}
            <input
              ref={urlRef}
              id={urlInputId}
              type="url"
              inputMode="url"
              placeholder="https://example.com/picture.jpg"
              value={state.url}
              onChange={(e) => dispatch({ type: "edit", url: e.target.value })}
              onKeyDown={handleUrlKeyDown}
              aria-invalid={state.error ? true : undefined}
              aria-describedby={state.error ? errorId : undefined}
              disabled={disabled || state.loading}
              className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-2 py-1 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-300 focus:outline-none focus:ring-2 focus:ring-primary-100"
            />
            <Button
              type="button"
              size="xs"
              disabled={disabled || state.loading || !state.url.trim()}
              onClick={() => void fetchFromUrl()}
            >
              {state.loading ? "Adding..." : "Add"}
            </Button>
          </div>
          {state.error ? (
            <p id={errorId} role="alert" className="text-xs text-error-500">
              {state.error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
