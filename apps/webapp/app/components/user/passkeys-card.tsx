/**
 * Passkeys card on the Security settings tab: lists the member's passkeys and
 * adds or removes them through `/api/passkeys`. The list itself comes from
 * the Security route's loader, which is revalidated after each change.
 *
 * @see {@link file://./../../routes/api+/passkeys.ts}
 * @see {@link file://./../../utils/passkey/webauthn-browser.ts}
 */
import { useReducer } from "react";
import { useRevalidator } from "react-router";
import { useHydrated } from "remix-utils/use-hydrated";
import { Button } from "~/components/shared/button";
import { Card } from "~/components/shared/card";
import { DateS } from "~/components/shared/date";
import {
  browserSupportsPasskeys,
  createPasskey,
  passkeyErrorMessage,
} from "~/utils/passkey/webauthn-browser";

/** One passkey as the Security loader returns it. */
export type PasskeyRow = {
  id: string;
  friendly_name?: string;
  created_at: string;
  last_used_at?: string | null;
};

type State = { busy: "add" | string | null; error: string | null };
type Action =
  | { type: "start"; busy: string }
  | { type: "fail"; error: string }
  | { type: "done" };

function reducer(_state: State, action: Action): State {
  switch (action.type) {
    case "start":
      return { busy: action.busy, error: null };
    case "fail":
      return { busy: null, error: action.error };
    case "done":
      return { busy: null, error: null };
  }
}

/**
 * Posts one intent to `/api/passkeys` and returns its JSON answer.
 *
 * @throws {Error} With the server's message when it refuses
 */
async function callPasskeysApi<T>(fields: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const response = await fetch("/api/passkeys", { method: "POST", body });
  const json = (await response.json().catch(() => null)) as
    | (T & { error?: { message?: string } | null })
    | null;
  if (!response.ok || !json || json.error) {
    throw new ServerMessage(
      json?.error?.message ?? "Something went wrong. Please try again."
    );
  }
  return json;
}

/** A refusal from the server, whose message is already written for people. */
class ServerMessage extends Error {}

/**
 * Lists and manages the member's passkeys.
 *
 * @param props.passkeys - The member's passkeys, newest first
 */
export function PasskeysCard({ passkeys }: { passkeys: PasskeyRow[] }) {
  const [state, dispatch] = useReducer(reducer, { busy: null, error: null });
  const revalidator = useRevalidator();
  // Support is only known in the browser; the server render assumes it.
  const hydrated = useHydrated();
  const supported = !hydrated || browserSupportsPasskeys();

  async function addPasskey() {
    dispatch({ type: "start", busy: "add" });
    try {
      const { challengeId, options } = await callPasskeysApi<{
        challengeId: string;
        options: Record<string, unknown>;
      }>({ intent: "options" });
      const credential = await createPasskey(options);
      await callPasskeysApi({
        intent: "verify",
        challengeId,
        credential: JSON.stringify(credential),
      });
      dispatch({ type: "done" });
      void revalidator.revalidate();
    } catch (cause) {
      dispatch({
        type: "fail",
        error:
          cause instanceof ServerMessage
            ? cause.message
            : passkeyErrorMessage(cause),
      });
    }
  }

  async function removePasskey(passkeyId: string) {
    if (
      !window.confirm(
        "Remove this passkey? The device it is on will no longer sign you in."
      )
    ) {
      return;
    }
    dispatch({ type: "start", busy: passkeyId });
    try {
      await callPasskeysApi({ intent: "delete", passkeyId });
      dispatch({ type: "done" });
      void revalidator.revalidate();
    } catch (cause) {
      dispatch({
        type: "fail",
        error:
          cause instanceof ServerMessage
            ? cause.message
            : "Something went wrong. Please try again.",
      });
    }
  }

  return (
    <Card className="my-0">
      <h3 className="text-text-lg font-semibold text-gray-900">Passkeys</h3>
      <p className="mt-1 text-sm text-gray-600">
        Sign in with your fingerprint, face or device PIN instead of a password.
        A passkey also counts as two-factor authentication.
      </p>

      {passkeys.length > 0 ? (
        <ul className="mt-4 divide-y divide-gray-200 rounded border border-gray-200">
          {passkeys.map((passkey) => (
            <li
              key={passkey.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-gray-900">
                  {passkey.friendly_name || "Passkey"}
                </p>
                <p className="text-xs text-gray-600">
                  Added <DateS date={passkey.created_at} />
                  {passkey.last_used_at ? (
                    <>
                      {" "}
                      · Last used <DateS date={passkey.last_used_at} />
                    </>
                  ) : null}
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={state.busy !== null}
                onClick={() => void removePasskey(passkey.id)}
              >
                {state.busy === passkey.id ? "Removing..." : "Remove"}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-5">
        {supported ? (
          <Button
            type="button"
            disabled={!hydrated || state.busy !== null}
            onClick={() => void addPasskey()}
          >
            {state.busy === "add"
              ? "Waiting for your device..."
              : "Add a passkey"}
          </Button>
        ) : (
          <p className="text-sm text-gray-600">
            This browser cannot use passkeys. Try a current version of Safari,
            Chrome, Edge or Firefox.
          </p>
        )}
        {state.error ? (
          <p className="mt-3 text-sm text-error-500" role="alert">
            {state.error}
          </p>
        ) : null}
      </div>
    </Card>
  );
}
