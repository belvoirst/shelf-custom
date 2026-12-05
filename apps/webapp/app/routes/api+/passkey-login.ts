/**
 * Sign in with a passkey. Public: listed in `publicPaths` in `server/index.ts`.
 *
 * `options` returns the challenge for `navigator.credentials.get`; `verify`
 * checks the signed answer, opens the session and sets the selected
 * workspace cookie the same way the password login does. It answers with
 * the page to open next, which the browser loads in full.
 *
 * @see {@link file://./../../modules/auth/passkey.server.ts}
 * @see {@link file://./../../components/auth/passkey-sign-in-button.tsx}
 */
import { data, type ActionFunctionArgs } from "react-router";
import { z } from "zod";
import {
  getAuthenticationOptions,
  signInWithPasskey,
} from "~/modules/auth/passkey.server";
import {
  getSelectedOrganization,
  setSelectedOrganizationIdCookie,
} from "~/modules/organization/context.server";
import { expireListPreferenceCookies, setCookie } from "~/utils/cookies.server";
import { makeShelfError } from "~/utils/error";
import {
  assertIsPost,
  error,
  parseData,
  payload,
  safeRedirect,
} from "~/utils/http.server";

const ActionSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("options") }),
  z.object({
    intent: z.literal("verify"),
    challengeId: z.string().min(1),
    credential: z.string().min(1),
    redirectTo: z.string().optional(),
  }),
]);

export async function action({ context, request }: ActionFunctionArgs) {
  try {
    assertIsPost(request);
    const form = parseData(await request.formData(), ActionSchema, {
      shouldBeCaptured: false,
    });

    if (form.intent === "options") {
      const { challenge_id, options } = await getAuthenticationOptions();
      return payload({ challengeId: challenge_id, options });
    }

    const authSession = await signInWithPasskey(
      form.challengeId,
      JSON.parse(form.credential) as unknown
    );
    const { organizationId } = await getSelectedOrganization({
      userId: authSession.userId,
      request,
    });
    context.setSession(authSession);

    return data(payload({ redirectTo: safeRedirect(form.redirectTo || "/") }), {
      headers: [
        ...(await expireListPreferenceCookies(request, { event: "sign-in" })),
        setCookie(await setSelectedOrganizationIdCookie(organizationId)),
      ],
    });
  } catch (cause) {
    const reason = makeShelfError(cause);
    return data(error(reason), { status: reason.status });
  }
}
