/**
 * "Sign in with a passkey" on the login page. Asks `/api/passkey-login` for a
 * challenge, lets the device sign it, sends the answer back, then loads the
 * page the server names in full so every loader sees the new session.
 *
 * @see {@link file://./../../routes/api+/passkey-login.ts}
 * @see {@link file://./../../utils/passkey/webauthn-browser.ts}
 */
import { useReducer } from "react";
import { useHydrated } from "remix-utils/use-hydrated";
import { Button } from "~/components/shared/button";
import {
  browserSupportsPasskeys,
  getPasskeyAssertion,
  passkeyErrorMessage,
} from "~/utils/passkey/webauthn-browser";

type State = { busy: boolean; error: string | null };
type Action = { type: "start" } | { type: "fail"; error: string };

function reducer(_state: State, action: Action): State {
  switch (action.type) {
    case "start":
      return { busy: true, error: null };
    case "fail":
      return { busy: false, error: action.error };
  }
}

/** A refusal from the server, whose message is already written for people. */
class ServerMessage extends Error {}

/** Posts one intent to `/api/passkey-login` and returns its JSON answer. */
async function callLoginApi<T>(fields: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const response = await fetch("/api/passkey-login", { method: "POST", body });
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

/**
 * The passkey sign-in button. Renders nothing in browsers without passkeys.
 *
 * @param props.redirectTo - Page to open after signing in
 */
export function PasskeySignInButton({ redirectTo }: { redirectTo?: string }) {
  const [state, dispatch] = useReducer(reducer, { busy: false, error: null });
  // Support is only known in the browser; the server render shows nothing.
  const hydrated = useHydrated();

  if (!hydrated || !browserSupportsPasskeys()) return null;

  async function signIn() {
    dispatch({ type: "start" });
    try {
      const { challengeId, options } = await callLoginApi<{
        challengeId: string;
        options: Record<string, unknown>;
      }>({ intent: "options" });
      const credential = await getPasskeyAssertion(options);
      const result = await callLoginApi<{ redirectTo: string }>({
        intent: "verify",
        challengeId,
        credential: JSON.stringify(credential),
        redirectTo: redirectTo ?? "",
      });
      window.location.assign(result.redirectTo);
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

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="secondary"
        className="text-center"
        disabled={state.busy}
        onClick={() => void signIn()}
      >
        {state.busy ? "Waiting for your device..." : "Sign in with a passkey"}
      </Button>
      {state.error ? (
        <p className="text-center text-sm text-error-500" role="alert">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}
