import { createCookieSessionStorage } from "react-router";
import { env } from "~/utils/env";
import { shouldUseSecureCookies } from "./secure-cookies";

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  expiresIn: number;
  expiresAt: number;
};

export const authSessionKey = "auth";

/**
 * Marks a session opened from the guest link, and how long it may last.
 * `key` is a fingerprint of the link secret it was opened with, so changing the
 * secret ends every guest session at once.
 */
export type GuestAccess = {
  expiresAt: number;
  key: string;
};

export const guestAccessKey = "guestAccess";

export type SessionData = {
  [authSessionKey]: AuthSession;
  [guestAccessKey]?: GuestAccess;
};

export type FlashData = { errorMessage: string };

/** Creates a session storage */
export function createSessionStorage() {
  return createCookieSessionStorage({
    cookie: {
      name: "__authSession",
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secrets: [env.SESSION_SECRET],
      secure: shouldUseSecureCookies(),
    },
  });
}
