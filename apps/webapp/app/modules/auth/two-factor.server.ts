/**
 * Two-factor authentication with an authenticator app (TOTP).
 *
 * The factors live in Supabase Auth (`auth.mfa_factors`). A session opened
 * with a password or an email code is at assurance level `aal1`; verifying a
 * code from the app returns a new session at `aal2`, which refreshing keeps.
 *
 * Enforcement is in the `protect` middleware (`server/middleware.ts`): a
 * member who has a verified factor and an `aal1` session is sent to
 * `/two-factor` before any other page. Because that check runs on every
 * protected request, it covers every way of signing in.
 *
 * A member who loses their device has their factors removed by an
 * administrator with direct database access (see `aio-reset-2fa` in the
 * all-in-one container).
 */
import QRCode from "qrcode-generator";
import type { AuthSession } from "@server/session";
import { db } from "~/database/db.server";
import type { ErrorLabel } from "~/utils/error";
import { ShelfError } from "~/utils/error";
import { authRequest, readTokenClaims } from "./auth-api.server";
import { mapAuthSession } from "./mappers.server";

const label: ErrorLabel = "Auth";

/** Friendly name of the one authenticator factor a member can have. */
const FACTOR_NAME = "Authenticator app";

/** How long a "has 2FA" lookup is reused for one member, in milliseconds. */
const CACHE_MS = 15_000;
const hasFactorCache = new Map<string, { value: boolean; at: number }>();

type GoTrueFactor = {
  id: string;
  factor_type: string;
  status: "verified" | "unverified";
  friendly_name?: string;
  created_at?: string;
};

/**
 * Reads the assurance level (`aal1` or `aal2`) from an access token. The
 * token comes from the signed session cookie, so it is not re-verified here.
 *
 * @param accessToken - The member's access token
 */
export function getAssuranceLevel(accessToken: string): string | null {
  return readTokenClaims(accessToken).aal ?? null;
}

/**
 * Whether the session was opened with a passkey. Passkey sign-ins are only
 * accepted when the device checked a fingerprint, face or PIN (see
 * `passkey.server.ts`), so they already count as two factors.
 *
 * @param accessToken - The member's access token
 */
export function signedInWithPasskey(accessToken: string): boolean {
  return (readTokenClaims(accessToken).amr ?? []).some(
    (entry) => entry.method === "passkey"
  );
}

/**
 * Whether the member has a verified authenticator app.
 *
 * @param userId - The member's id
 */
export async function hasVerifiedTotp(userId: string): Promise<boolean> {
  const cached = hasFactorCache.get(userId);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM auth.mfa_factors
    WHERE user_id::text = ${userId}
    AND factor_type = 'totp'
    AND status = 'verified'
    LIMIT 1
  `;
  const value = rows.length > 0;
  hasFactorCache.set(userId, { value, at: Date.now() });
  return value;
}

/** Forgets the cached answer for one member after their factors change. */
function forget(userId: string) {
  hasFactorCache.delete(userId);
}

/**
 * Whether this session still has to pass the code step.
 *
 * @param auth - The session from the cookie
 */
export async function needsSecondFactor(auth: AuthSession): Promise<boolean> {
  if (getAssuranceLevel(auth.accessToken) === "aal2") return false;
  if (signedInWithPasskey(auth.accessToken)) return false;
  return hasVerifiedTotp(auth.userId);
}

/**
 * The member's authenticator factors.
 *
 * @param accessToken - The member's access token
 */
async function listTotpFactors(accessToken: string) {
  const user = await authRequest<{ factors?: GoTrueFactor[] | null }>("/user", {
    method: "GET",
    accessToken,
  });
  return (user.factors ?? []).filter((f) => f.factor_type === "totp");
}

/**
 * The member's 2FA status for the settings page.
 *
 * @param accessToken - The member's access token
 */
export async function getTwoFactorStatus(accessToken: string) {
  const verified = (await listTotpFactors(accessToken)).find(
    (f) => f.status === "verified"
  );
  return {
    enabled: Boolean(verified),
    enabledAt: verified?.created_at ?? null,
  };
}

/**
 * Draws the `otpauth://` link as a small SVG QR code. Supabase also returns a
 * QR code, but as raw SVG markup hundreds of kilobytes long.
 *
 * @param uri - The factor's `otpauth://` link
 */
function qrDataUrl(uri: string) {
  const code = QRCode(0, "M");
  code.addData(uri);
  code.make();
  const svg = code.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/**
 * Starts adding an authenticator app: returns the QR code to scan and the
 * secret to type in by hand. Unfinished earlier attempts are removed first.
 *
 * @param auth - The member's session
 * @param issuer - Name the app shows next to the codes
 */
export async function startTotpEnrollment(auth: AuthSession, issuer: string) {
  const factors = await listTotpFactors(auth.accessToken);
  if (factors.some((f) => f.status === "verified")) {
    throw new ShelfError({
      cause: null,
      message: "Two-factor authentication is already on.",
      label,
      status: 400,
      shouldBeCaptured: false,
    });
  }
  for (const factor of factors) {
    await authRequest(`/factors/${factor.id}`, {
      method: "DELETE",
      accessToken: auth.accessToken,
    });
  }

  const created = await authRequest<{
    id: string;
    totp: { qr_code: string; secret: string; uri: string };
  }>("/factors", {
    method: "POST",
    accessToken: auth.accessToken,
    body: {
      factor_type: "totp",
      friendly_name: FACTOR_NAME,
      issuer,
    },
  });

  return {
    factorId: created.id,
    qrCode: qrDataUrl(created.totp.uri),
    secret: created.totp.secret,
  };
}

/**
 * Checks a code from the app against a factor and returns the upgraded
 * (`aal2`) session. Used both to finish adding the app and at sign-in.
 *
 * @param auth - The member's current session
 * @param factorId - The factor the code belongs to
 * @param code - The 6-digit code
 */
async function verifyCode(auth: AuthSession, factorId: string, code: string) {
  const challenge = await authRequest<{ id: string }>(
    `/factors/${factorId}/challenge`,
    { method: "POST", body: {}, accessToken: auth.accessToken }
  );
  try {
    const session = await authRequest<Parameters<typeof mapAuthSession>[0]>(
      `/factors/${factorId}/verify`,
      {
        method: "POST",
        body: { challenge_id: challenge.id, code },
        accessToken: auth.accessToken,
      }
    );
    forget(auth.userId);
    return mapAuthSession(session);
  } catch (cause) {
    throw new ShelfError({
      cause,
      message: "That code is not right. Check the app and try again.",
      label,
      status: 400,
      shouldBeCaptured: false,
    });
  }
}

/**
 * Finishes adding an authenticator app.
 *
 * @param auth - The member's session
 * @param factorId - The factor from {@link startTotpEnrollment}
 * @param code - The first code the app shows
 */
export function finishTotpEnrollment(
  auth: AuthSession,
  factorId: string,
  code: string
) {
  return verifyCode(auth, factorId, code);
}

/**
 * The sign-in code step: checks a code against the member's verified app.
 *
 * @param auth - The member's `aal1` session
 * @param code - The 6-digit code
 */
export async function verifySignInCode(auth: AuthSession, code: string) {
  const factor = (await listTotpFactors(auth.accessToken)).find(
    (f) => f.status === "verified"
  );
  if (!factor) {
    throw new ShelfError({
      cause: null,
      message: "Two-factor authentication is not on for this account.",
      label,
      status: 400,
      shouldBeCaptured: false,
    });
  }
  return verifyCode(auth, factor.id, code);
}

/**
 * Turns two-factor authentication off. Needs an `aal2` session, so only a
 * member who has passed the code step can remove the app.
 *
 * @param auth - The member's session
 */
export async function disableTotp(auth: AuthSession) {
  if (getAssuranceLevel(auth.accessToken) !== "aal2") {
    throw new ShelfError({
      cause: null,
      message:
        "To turn this off, log out and sign in again with your password and authenticator code.",
      label,
      status: 403,
      shouldBeCaptured: false,
    });
  }
  for (const factor of await listTotpFactors(auth.accessToken)) {
    await authRequest(`/factors/${factor.id}`, {
      method: "DELETE",
      accessToken: auth.accessToken,
    });
  }
  forget(auth.userId);
}
