/**
 * Moves units of scanned quantity-tracked assets to one location.
 *
 * Called by the scanner's "Update location" drawer, after the whole-asset
 * request for its other rows. `moves` is a JSON list of
 * `{ assetId, from, quantity }`, where `from` is a location id or
 * `"unplaced"`.
 *
 * @see {@link file://./../../modules/asset/scan-unit-moves.server.ts}
 * @see {@link file://./../../components/scanner/drawer/uses/update-location-drawer.tsx}
 */
import { data, type ActionFunctionArgs } from "react-router";
import { z } from "zod";
import { moveScannedUnits } from "~/modules/asset/scan-unit-moves.server";
import { makeShelfError } from "~/utils/error";
import { assertIsPost, error, parseData, payload } from "~/utils/http.server";
import {
  PermissionAction,
  PermissionEntity,
} from "~/utils/permissions/permission.data";
import { requirePermission } from "~/utils/roles.server";
import { MAX_LIST_ITEMS } from "~/utils/zod";

const MoveSchema = z.object({
  assetId: z.string().min(1),
  from: z.string().min(1),
  quantity: z.number().int().positive(),
});

const ActionSchema = z.object({
  toLocationId: z.string().min(1, "Please select a location"),
  moves: z
    .string()
    .transform((value, ctx) => {
      try {
        return JSON.parse(value) as unknown;
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid moves" });
        return z.NEVER;
      }
    })
    .pipe(z.array(MoveSchema).min(1).max(MAX_LIST_ITEMS)),
});

export async function action({ context, request }: ActionFunctionArgs) {
  const authSession = context.getSession();
  const userId = authSession.userId;

  try {
    assertIsPost(request);

    const { organizationId } = await requirePermission({
      userId,
      request,
      entity: PermissionEntity.asset,
      action: PermissionAction.update,
    });

    const { toLocationId, moves } = parseData(
      await request.formData(),
      ActionSchema
    );

    const { moved } = await moveScannedUnits({
      organizationId,
      userId,
      toLocationId,
      moves,
    });

    return data(payload({ moved }));
  } catch (cause) {
    const reason = makeShelfError(cause, { userId });
    return data(error(reason), { status: reason.status });
  }
}
