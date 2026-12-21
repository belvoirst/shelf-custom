/**
 * The guest link: a secret URL (`/guest/<key>`) that signs whoever opens it
 * into one shared account, for people who only need to look things up. Turned
 * on by setting both `GUEST_ACCESS_KEY` and `GUEST_ACCESS_EMAIL`.
 *
 * A guest session is view-only, lasts {@link GUEST_SESSION_HOURS} hours, never
 * shows asset values and ends when the key changes. The rules are applied by
 * `guestGuard` in `server/middleware.ts`.
 *
 * @see {@link file://./../../routes/guest.$key.tsx}
 */

import { createHash, timingSafeEqual } from "node:crypto";
import type { AuthSession, GuestAccess } from "@server/session";
import { getSupabaseAdmin } from "~/integrations/supabase/client";
import type { ErrorLabel } from "~/utils/error";
import { ShelfError } from "~/utils/error";
import { mapAuthSession } from "./mappers.server";

const label: ErrorLabel = "Auth";

/** How long one scan of the guest link keeps a person signed in. */
export const GUEST_SESSION_HOURS = 1.5;

/** The shortest key accepted, so the link cannot be guessed. */
export const GUEST_KEY_MIN_LENGTH = 24;

/** The path the guest link opens. */
export const GUEST_LINK_PATH = "/guest";

/** Where a guest lands, and where a page closed to guests sends them. */
export const GUEST_HOME_PATH = "/assets";

export type GuestAccessConfig = {
  /** The secret in the link. */
  key: string;
  /** The shared account the link signs into. */
  email: string;
};

/**
 * Reads the guest link settings.
 *
 * @param env - The environment to read, `process.env` by default
 * @returns The settings, or null when the link is off: either setting is
 *   missing, or the key is shorter than {@link GUEST_KEY_MIN_LENGTH}
 */
export function readGuestAccessConfig(
  env: Record<string, string | undefined> = process.env
): GuestAccessConfig | null {
  const key = env.GUEST_ACCESS_KEY?.trim() ?? "";
  const email = env.GUEST_ACCESS_EMAIL?.trim().toLowerCase() ?? "";
  if (key.length < GUEST_KEY_MIN_LENGTH || !email) return null;
  return { key, email };
}

/** A SHA-256 digest of a key, so keys are compared and stored without the secret. */
function digest(key: string): Buffer {
  return createHash("sha256").update(key).digest();
}

/**
 * A short fingerprint of a key, kept in the guest's session to tell whether
 * the key has changed since they signed in.
 *
 * @param key - The guest link key
 * @returns A hex fingerprint that does not reveal the key
 */
export function fingerprintGuestKey(key: string): string {
  return digest(key).toString("hex").slice(0, 32);
}

/**
 * Whether a key from a link is the configured one, compared in constant time.
 *
 * @param config - The guest link settings
 * @param provided - The key from the link
 * @returns true for the configured key
 */
export function guestKeyMatches(
  config: GuestAccessConfig,
  provided: string
): boolean {
  return timingSafeEqual(digest(config.key), digest(provided));
}

/**
 * The guest marker for a session opened now.
 *
 * @param config - The guest link settings
 * @param now - The current time in ms, for tests
 * @returns The marker to store in the session
 */
export function newGuestAccess(
  config: GuestAccessConfig,
  now: number = Date.now()
): GuestAccess {
  return {
    expiresAt: now + GUEST_SESSION_HOURS * 60 * 60 * 1000,
    key: fingerprintGuestKey(config.key),
  };
}

/**
 * Whether a guest session may continue: the link is still on, its key has not
 * changed and the session has not run out.
 *
 * @param access - The guest marker from the session
 * @param config - The current guest link settings, null when the link is off
 * @param now - The current time in ms, for tests
 * @returns true while the session is still good
 */
export function isGuestAccessCurrent(
  access: GuestAccess,
  config: GuestAccessConfig | null,
  now: number = Date.now()
): boolean {
  return (
    config !== null &&
    access.key === fingerprintGuestKey(config.key) &&
    access.expiresAt > now
  );
}

/** Pages a guest is sent away from: account, workspace and booking areas. */
const GUEST_CLOSED_PREFIXES = [
  "/home",
  "/dashboard",
  "/account-details",
  "/settings",
  "/bookings",
  "/calendar",
  "/reports",
  "/audits",
  "/reminders",
];

/**
 * Any path segment naming bookings (`/assets/:id/bookings`,
 * `/kits/:id/assets/create-new-booking`, `/api/bookings.get-all`): guests
 * never see or make bookings.
 */
const GUEST_BOOKING_SEGMENT = /\/[^/]*booking/i;

/** The only path a guest may send changes to: signing out. */
const GUEST_WRITABLE_PATHS = new Set(["/logout"]);

/**
 * What to do with a request made in a guest session.
 *
 * @param method - The HTTP method
 * @param path - The request path, without a trailing `.data`
 * @returns "allow" to let it through, "read-only" to refuse a change, or
 *   "redirect" to send the guest to {@link GUEST_HOME_PATH}
 */
export function guestRequestRule(
  method: string,
  path: string
): "allow" | "read-only" | "redirect" {
  const isRead = method === "GET" || method === "HEAD";
  if (!isRead) {
    return GUEST_WRITABLE_PATHS.has(path) ? "allow" : "read-only";
  }
  const closed =
    GUEST_BOOKING_SEGMENT.test(path) ||
    GUEST_CLOSED_PREFIXES.some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`)
    );
  return closed ? "redirect" : "allow";
}

/** One of the guest account's workspaces, as {@link pickGuestWorkspaceId} reads it. */
export type GuestWorkspace = {
  id: string;
  type: "PERSONAL" | "TEAM";
};

/**
 * The workspace a guest session opens in. Always a team workspace: the guest
 * account owns its personal workspace, so opening that one would show it as
 * an owner, with none of the team's assets.
 *
 * @param workspaces - Every workspace the guest account belongs to
 * @param lastSelectedId - The account's last chosen workspace, if any
 * @returns The last chosen workspace when it is a team one, otherwise the
 *   first team workspace, or null when the account has joined no team
 */
export function pickGuestWorkspaceId(
  workspaces: readonly GuestWorkspace[],
  lastSelectedId: string | null
): string | null {
  const teams = workspaces.filter((workspace) => workspace.type === "TEAM");
  const lastSelected = teams.find(
    (workspace) => workspace.id === lastSelectedId
  );
  return (lastSelected ?? teams[0])?.id ?? null;
}

/**
 * Opens a session for the shared guest account without its password: a
 * sign-in link is made with the admin client and redeemed on the server, so
 * nothing is emailed.
 *
 * @param email - The shared account's address
 * @param visitor - The visitor's IP, for Supabase's per-IP limits
 * @returns The new auth session
 * @throws {ShelfError} When the account does not exist or Supabase refuses
 */
export async function signInAsGuest(
  email: string,
  { clientIp }: { clientIp?: string | null } = {}
): Promise<AuthSession> {
  try {
    const admin = getSupabaseAdmin({ clientIp });
    const { data: link, error: linkError } =
      await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (linkError) throw linkError;

    const { data, error } = await admin.auth.verifyOtp({
      token_hash: link.properties.hashed_token,
      type: "magiclink",
    });
    if (error) throw error;
    if (!data.session) {
      throw new ShelfError({
        cause: null,
        message: "The session returned by Supabase is null",
        label,
      });
    }
    return mapAuthSession(data.session);
  } catch (cause) {
    throw new ShelfError({
      cause,
      message:
        "The guest link could not sign you in. Ask the person who runs Shelf to check the guest account.",
      label,
      status: 503,
    });
  }
}
