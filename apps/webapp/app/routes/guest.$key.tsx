/**
 * The guest link, `/guest/<key>`: signs whoever opens it into the shared guest
 * account and sends them to the asset list.
 *
 * The session always opens in a team workspace the guest account has joined,
 * never in the account's own personal workspace.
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
import { db } from "~/database/db.server";
import {
  GUEST_HOME_PATH,
  guestKeyMatches,
  newGuestAccess,
  pickGuestWorkspaceId,
  readGuestAccessConfig,
  signInAsGuest,
} from "~/modules/auth/guest-access.server";
import { setSelectedOrganizationIdCookie } from "~/modules/organization/context.server";
import { getClientIpFromHeaders } from "~/utils/client-ip.server";
import { setCookie } from "~/utils/cookies.server";
import { isLikeShelfError } from "~/utils/error";
import { Logger } from "~/utils/logger";

/** Plain-text answer for a link that does not open anything. */
function notFound() {
  return new Response("This link is not valid.", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/** Plain-text answer for a guest account that has not joined a team workspace. */
function noTeamWorkspace() {
  return new Response(
    "The guest account has not joined a team workspace yet. Ask the person who runs Shelf to invite it to the team.",
    { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
  );
}

/**
 * The team workspace a guest session opens in, remembered on the account so
 * every later page load picks the same one.
 *
 * @param userId - The guest account's user id
 * @returns The workspace id, or null when the account has joined no team
 */
async function resolveGuestWorkspaceId(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      lastSelectedOrganizationId: true,
      userOrganizations: {
        select: { organization: { select: { id: true, type: true } } },
      },
    },
  });
  const organizationId = pickGuestWorkspaceId(
    user?.userOrganizations.map((membership) => membership.organization) ?? [],
    user?.lastSelectedOrganizationId ?? null
  );
  if (organizationId && organizationId !== user?.lastSelectedOrganizationId) {
    await db.user.update({
      where: { id: userId },
      data: { lastSelectedOrganizationId: organizationId },
    });
  }
  return organizationId;
}

/**
 * Checks the key, opens a guest session and redirects to the asset list.
 *
 * @returns A redirect into Shelf, a 404 for an unknown key, or a 503 when the
 *   guest account cannot be signed in or has joined no team workspace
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
    const organizationId = await resolveGuestWorkspaceId(authSession.userId);
    if (!organizationId) return noTeamWorkspace();

    context.setSession(authSession);
    context.setGuestAccess(newGuestAccess(config));
    return redirect(GUEST_HOME_PATH, {
      headers: [
        setCookie(await setSelectedOrganizationIdCookie(organizationId)),
      ],
    });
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
