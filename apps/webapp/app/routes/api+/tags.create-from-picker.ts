/**
 * POST /api/tags/create-from-picker
 *
 * Creates a tag from the name typed into the asset form's tags box, or
 * returns the workspace's tag with that name. Answers `{ tag }` with the
 * tag's id and name so the picker can select it straight away.
 *
 * @see {@link file://../../modules/tag/create-from-picker.server.ts}
 * @see {@link file://../../components/assets/form.tsx} - The consumer
 */
import { data, type ActionFunctionArgs } from "react-router";
import { z } from "zod";
import { findOrCreateAssetTag } from "~/modules/tag/create-from-picker.server";
import { makeShelfError } from "~/utils/error";
import { assertIsPost, error, parseData, payload } from "~/utils/http.server";
import { labelNameSchema } from "~/utils/label-form-fields";
import {
  PermissionAction,
  PermissionEntity,
} from "~/utils/permissions/permission.data";
import { requirePermission } from "~/utils/roles.server";

export async function action({ context, request }: ActionFunctionArgs) {
  const { userId } = context.getSession();

  try {
    assertIsPost(request);

    const { organizationId } = await requirePermission({
      userId,
      request,
      entity: PermissionEntity.tag,
      action: PermissionAction.create,
    });

    const { name } = parseData(
      await request.formData(),
      z.object({ name: labelNameSchema })
    );

    const tag = await findOrCreateAssetTag({ name, organizationId, userId });
    return payload({ tag });
  } catch (cause) {
    const reason = makeShelfError(cause, { userId });
    return data(error(reason), { status: reason.status });
  }
}
