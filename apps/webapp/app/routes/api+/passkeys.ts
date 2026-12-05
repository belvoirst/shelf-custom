/**
 * Passkey management for the signed-in member, called by the Passkeys card on
 * the Security settings tab.
 *
 * Adding a passkey is two calls: `options` returns the challenge for
 * `navigator.credentials.create`, and `verify` stores what the device made.
 * `delete` removes one passkey. Every intent needs `aal2` from members who
 * have an authenticator app (see `assertCanManagePasskeys`).
 *
 * @see {@link file://./../../modules/auth/passkey.server.ts}
 * @see {@link file://./../../components/user/passkeys-card.tsx}
 */
import { data, type ActionFunctionArgs } from "react-router";
import { z } from "zod";
import {
  assertCanManagePasskeys,
  deletePasskey,
  getRegistrationOptions,
  verifyRegistration,
} from "~/modules/auth/passkey.server";
import { makeShelfError } from "~/utils/error";
import { assertIsPost, error, parseData, payload } from "~/utils/http.server";
import {
  PermissionAction,
  PermissionEntity,
} from "~/utils/permissions/permission.data";
import { requirePermission } from "~/utils/roles.server";

const ActionSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("options") }),
  z.object({
    intent: z.literal("verify"),
    challengeId: z.string().min(1),
    credential: z.string().min(1),
  }),
  z.object({ intent: z.literal("delete"), passkeyId: z.string().min(1) }),
]);

export async function action({ context, request }: ActionFunctionArgs) {
  const auth = context.getSession();
  try {
    assertIsPost(request);
    await requirePermission({
      userId: auth.userId,
      request,
      entity: PermissionEntity.userData,
      action: PermissionAction.update,
    });
    const form = parseData(await request.formData(), ActionSchema, {
      shouldBeCaptured: false,
    });
    await assertCanManagePasskeys(auth);

    switch (form.intent) {
      case "options": {
        const { challenge_id, options } = await getRegistrationOptions(
          auth.accessToken
        );
        return payload({ challengeId: challenge_id, options });
      }
      case "verify": {
        await verifyRegistration(
          auth.accessToken,
          form.challengeId,
          JSON.parse(form.credential) as unknown
        );
        return payload({ ok: true });
      }
      case "delete": {
        await deletePasskey(auth.accessToken, form.passkeyId);
        return payload({ ok: true });
      }
    }
  } catch (cause) {
    const reason = makeShelfError(cause, { userId: auth.userId });
    return data(error(reason), { status: reason.status });
  }
}
