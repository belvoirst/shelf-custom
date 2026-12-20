/**
 * The guest link, `/guest/<key>`: signs whoever opens it into the shared guest
 * account and sends them to the asset list.
 *
 * A resource route (no component): it only redirects or answers in plain text.
 * A wrong key, or a link that is switched off, gets the same 404, so the
 * answer never says whether guest access exists.
 *
 * @see {@link file://./../modules/auth/guest-access.server.ts}
 * @see {@link file://./../../server/middleware.ts} `guestGuard`
 */

import type { LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";
import {
  GUEST_HOME_PATH,
  guestKeyMatches,
  newGuestAccess,
  readGuestAccessConfig,
  signInAsGuest,
} from "~/modules/auth/guest-access.server";
import { getClientIpFromHeaders } from "~/utils/client-ip.server";
import { isLikeShelfError } from "~/utils/error";
import { Logger } from "~/utils/logger";

/** Plain-text answer for a link that does not open anything. */
function notFound() {
  return new Response("This link is not valid.", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/**
 * Checks the key, opens a guest session and redirects to the asset list.
 *
 * @returns A redirect into Shelf, a 404 for an unknown key, or a 503 when the
 *   guest account cannot be signed in
 */
export async function loader({ context, request, params }: LoaderFunctionArgs) {
  const config = readGuestAccessConfig();
  if (!config || !guestKeyMatches(config, params.key ?? "")) {
    return notFound();
  }

  try {
    const authSession = await signInAsGuest(config.email, {
      clientIp: getClientIpFromHeaders(request.headers),
    });
    context.setSession(authSession);
    context.setGuestAccess(newGuestAccess(config));
    return redirect(GUEST_HOME_PATH);
  } catch (cause) {
    Logger.error(cause);
    const message = isLikeShelfError(cause)
      ? cause.message
      : "The guest link could not sign you in.";
    return new Response(message, {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
