/**
 * Image from a web address
 *
 * Downloads an image the user pasted as a URL and returns its bytes, so the
 * image field can hand it to the normal upload as if it were a picked file.
 * Browsers cannot read most third-party images themselves (CORS), which is
 * why this runs on the server. The safety checks live in
 * `~/modules/asset/image-from-url.server`.
 */
import { data, type ActionFunctionArgs } from "react-router";
import { z } from "zod";
import { downloadImageFromUrl } from "~/modules/asset/image-from-url.server";
import { makeShelfError } from "~/utils/error";
import { error, parseData } from "~/utils/http.server";
import {
  PermissionAction,
  PermissionEntity,
} from "~/utils/permissions/permission.data";
import { requirePermission } from "~/utils/roles.server";

export async function action({ context, request }: ActionFunctionArgs) {
  const { userId } = context.getSession();

  try {
    await requirePermission({
      userId,
      request,
      entity: PermissionEntity.asset,
      action: PermissionAction.create,
    });

    const { url } = parseData(
      await request.formData(),
      z.object({ url: z.string().trim().url("Enter a full web address.") })
    );

    return await downloadImageFromUrl(url);
  } catch (cause) {
    const reason = makeShelfError(cause, { userId });
    return data(error(reason), { status: reason.status });
  }
}
