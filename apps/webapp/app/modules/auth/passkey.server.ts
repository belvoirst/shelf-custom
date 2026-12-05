/**
 * Passkeys: signing in with a device (Face ID, Touch ID, Windows Hello, a
 * phone) instead of a password.
 *
 * Supabase Auth stores the passkeys and checks every signature. This module
 * passes the browser's WebAuthn messages through to it, and adds one rule of
 * Shelf's own: a passkey sign-in must carry the device's "user verified" flag
 * (a fingerprint, face or PIN was checked). With that rule a passkey counts
 * as two factors, so members with two-factor authentication skip the code
 * step after a passkey sign-in (see `two-factor.server.ts`).
 *
 * Passkeys are on when the server runs with `PASSKEYS_ENABLED=true`, which the
 * all-in-one container sets for https:// addresses and localhost (browsers
 * refuse passkeys anywhere else).
 */
import type { AuthSession } from "@server/session";
import type { ErrorLabel } from "~/utils/error";
import { ShelfError } from "~/utils/error";
import { authRequest } from "./auth-api.server";
import { mapAuthSession } from "./mappers.server";
import { getAssuranceLevel, hasVerifiedTotp } from "./two-factor.server";

const label: ErrorLabel = "Auth";

/** A WebAuthn options object, passed to the browser as Supabase returns it. */
type WebAuthnOptions = Record<string, unknown>;

export type PasskeyListItem = {
  id: string;
  friendly_name?: string;
  created_at: string;
  last_used_at?: string | null;
};

/** Whether this server offers passkeys. */
export function passkeysEnabled() {
  return process.env.PASSKEYS_ENABLED === "true";
}

/** Throws when passkeys are off, so no request reaches Supabase Auth. */
function assertEnabled() {
  if (!passkeysEnabled()) {
    throw new ShelfError({
      cause: null,
      message: "Passkeys are not available on this server.",
      label,
      status: 404,
      shouldBeCaptured: false,
    });
  }
}

/**
 * Adding or removing a passkey changes how the account signs in, so a member
 * with an authenticator app must have passed its code step in this session
 * (`aal2`). Supabase Auth applies the same rule to adding a passkey; checking
 * here first gives the member words they can act on.
 *
 * @param auth - The member's session
 * @throws {ShelfError} 403 when the session has not passed the code step
 */
export async function assertCanManagePasskeys(auth: AuthSession) {
  assertEnabled();
  if (getAssuranceLevel(auth.accessToken) === "aal2") return;
  if (!(await hasVerifiedTotp(auth.userId))) return;
  throw new ShelfError({
    cause: null,
    message:
      "To add or remove passkeys, log out and sign in again with your password and authenticator code.",
    label,
    status: 403,
    shouldBeCaptured: false,
  });
}

/**
 * The member's passkeys, newest first.
 *
 * @param accessToken - The member's access token
 */
export async function listPasskeys(accessToken: string) {
  assertEnabled();
  const items = await authRequest<PasskeyListItem[] | null>("/passkeys", {
    method: "GET",
    accessToken,
  });
  return (items ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/**
 * Step 1 of adding a passkey: the options for `navigator.credentials.create`.
 *
 * @param accessToken - The member's access token
 */
export function getRegistrationOptions(accessToken: string) {
  assertEnabled();
  return authRequest<{ challenge_id: string; options: WebAuthnOptions }>(
    "/passkeys/registration/options",
    { method: "POST", body: {}, accessToken }
  );
}

/**
 * Step 2 of adding a passkey: stores the credential the browser created.
 *
 * @param accessToken - The member's access token
 * @param challengeId - From {@link getRegistrationOptions}
 * @param credential - The credential, serialised by the browser helper
 */
export function verifyRegistration(
  accessToken: string,
  challengeId: string,
  credential: unknown
) {
  assertEnabled();
  return authRequest<PasskeyListItem>("/passkeys/registration/verify", {
    method: "POST",
    body: { challenge_id: challengeId, credential },
    accessToken,
  });
}

/**
 * Removes one of the member's passkeys.
 *
 * @param accessToken - The member's access token
 * @param passkeyId - The passkey to remove
 */
export async function deletePasskey(accessToken: string, passkeyId: string) {
  assertEnabled();
  await authRequest(`/passkeys/${encodeURIComponent(passkeyId)}`, {
    method: "DELETE",
    accessToken,
  });
}

/** Step 1 of a passkey sign-in: options for `navigator.credentials.get`. */
export function getAuthenticationOptions() {
  assertEnabled();
  return authRequest<{ challenge_id: string; options: WebAuthnOptions }>(
    "/passkeys/authentication/options",
    { method: "POST", body: {} }
  );
}

/**
 * Whether a signed assertion says the device checked a fingerprint, face or
 * PIN: bit 2 (UV) of the flags byte that follows the 32-byte RP ID hash in
 * `authenticatorData`. Supabase verifies the signature over these bytes, so
 * the flag cannot be changed without the sign-in failing.
 *
 * @param credential - The assertion, serialised by the browser helper
 */
function hasUserVerification(credential: unknown) {
  const data = (credential as { response?: { authenticatorData?: unknown } })
    ?.response?.authenticatorData;
  if (typeof data !== "string") return false;
  const bytes = Buffer.from(data, "base64url");
  return bytes.length > 32 && (bytes[32] & 0x04) !== 0;
}

/**
 * Step 2 of a passkey sign-in: checks the assertion and opens a session.
 *
 * @param challengeId - From {@link getAuthenticationOptions}
 * @param credential - The assertion, serialised by the browser helper
 * @returns The new session
 */
export async function signInWithPasskey(
  challengeId: string,
  credential: unknown
) {
  assertEnabled();
  if (!hasUserVerification(credential)) {
    throw new ShelfError({
      cause: null,
      message:
        "Your device did not check your fingerprint, face or PIN. Use a passkey with screen lock, or sign in with your email.",
      label,
      status: 400,
      shouldBeCaptured: false,
    });
  }
  try {
    const session = await authRequest<Parameters<typeof mapAuthSession>[0]>(
      "/passkeys/authentication/verify",
      { method: "POST", body: { challenge_id: challengeId, credential } }
    );
    return mapAuthSession(session);
  } catch (cause) {
    throw new ShelfError({
      cause,
      message:
        "That passkey could not be used to sign in. Try again, or sign in with your email.",
      label,
      status: 400,
      shouldBeCaptured: false,
    });
  }
}
