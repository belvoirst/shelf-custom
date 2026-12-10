/**
 * Moves units of quantity-tracked assets to one location, for the scanner's
 * "Update location" drawer.
 *
 * Each move names an asset, a source (a location holding a manual placement
 * of it, or its unplaced pool) and a number of units. Every move is checked
 * against the assets as stored before any of them runs, so a list with one
 * bad row moves nothing. Each move then runs through the asset page's own
 * services (`moveAssetLocationUnits`, `placeUnplacedUnits`), which lock the
 * asset, keep the stock ledger and write the notes and activity events, so a
 * scanner move is recorded exactly like one made on the asset page.
 *
 * @see {@link file://./../../routes/api+/assets.scan-move-units.ts}
 * @see {@link file://./../../components/scanner/drawer/uses/unit-moves.ts}
 */
import { AssetType } from "@prisma/client";
import { UNPLACED_SOURCE } from "~/components/scanner/drawer/uses/unit-moves";
import { db } from "~/database/db.server";
import type { ErrorLabel } from "~/utils/error";
import { ShelfError } from "~/utils/error";
import { assertLocationBelongsToOrg } from "~/utils/org-validation.server";
import { moveAssetLocationUnits, placeUnplacedUnits } from "./service.server";

const label: ErrorLabel = "Assets";

/** One requested move. */
export type ScanUnitMove = {
  assetId: string;
  /** A location id, or `UNPLACED_SOURCE`. */
  from: string;
  quantity: number;
};

/** The stored facts a move is checked against. */
export type StoredUnitAsset = {
  id: string;
  title: string;
  type: AssetType;
  quantity: number | null;
  /** Manual placements only (`assetKitId` null). */
  placements: { locationId: string; quantity: number }[];
};

/**
 * Checks every move against the stored assets, and drops the moves that
 * would leave units where they are (source is the destination).
 *
 * @param args.moves - The requested moves
 * @param args.assets - The stored assets they name, from this workspace
 * @param args.toLocationId - Where the units go
 * @returns The moves to run, in the order given
 * @throws {ShelfError} 400 naming the first asset whose move cannot run: not
 *   found in this workspace, not quantity-tracked, named twice, or asking for
 *   more units than its source holds
 */
export function checkScanUnitMoves({
  moves,
  assets,
  toLocationId,
}: {
  moves: ScanUnitMove[];
  assets: StoredUnitAsset[];
  toLocationId: string;
}): ScanUnitMove[] {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const seen = new Set<string>();

  const refuse = (message: string, assetId: string) =>
    new ShelfError({
      cause: null,
      message,
      label,
      status: 400,
      additionalData: { assetId },
      shouldBeCaptured: false,
    });

  for (const move of moves) {
    const asset = byId.get(move.assetId);
    if (!asset) {
      throw refuse(
        "An asset in the list was not found. Refresh the page and scan it again.",
        move.assetId
      );
    }
    if (asset.type !== AssetType.QUANTITY_TRACKED) {
      throw refuse(
        `"${asset.title}" is not quantity-tracked, so it moves as a whole.`,
        asset.id
      );
    }
    if (seen.has(asset.id)) {
      throw refuse(`"${asset.title}" is in the list twice.`, asset.id);
    }
    seen.add(asset.id);

    const placedTotal = asset.placements.reduce(
      (sum, row) => sum + row.quantity,
      0
    );
    const available =
      move.from === UNPLACED_SOURCE
        ? (asset.quantity ?? 0) - placedTotal
        : asset.placements.find((row) => row.locationId === move.from)
            ?.quantity ?? 0;

    if (move.quantity > available) {
      throw refuse(
        available > 0
          ? `"${asset.title}" has only ${available} unit(s) there. Scan it again to see where its units are now.`
          : `"${asset.title}" has no units there now. Scan it again to see where its units are.`,
        asset.id
      );
    }
  }

  return moves.filter((move) => move.from !== toLocationId);
}

/**
 * Moves the units of each scanned quantity-tracked asset to one location.
 *
 * @param args.organizationId - The workspace; every asset and location must
 *   belong to it
 * @param args.userId - The acting user, recorded on notes and events
 * @param args.toLocationId - Where the units go
 * @param args.moves - One move per asset
 * @returns How many moves ran (moves whose source was the destination are
 *   skipped)
 * @throws {ShelfError} When the destination or an asset is not in this
 *   workspace, or a move cannot run (see {@link checkScanUnitMoves}). A
 *   failure after some moves ran names the ones that did.
 */
export async function moveScannedUnits({
  organizationId,
  userId,
  toLocationId,
  moves,
}: {
  organizationId: string;
  userId: string;
  toLocationId: string;
  moves: ScanUnitMove[];
}): Promise<{ moved: number }> {
  await assertLocationBelongsToOrg({
    locationId: toLocationId,
    organizationId,
  });

  const stored = await db.asset.findMany({
    where: {
      id: { in: moves.map((move) => move.assetId) },
      organizationId,
      // Archived assets are out of service; the drawer blocks them too.
      archivedAt: null,
    },
    select: {
      id: true,
      title: true,
      type: true,
      quantity: true,
      assetLocations: {
        where: { assetKitId: null },
        select: { locationId: true, quantity: true },
      },
    },
  });

  const toRun = checkScanUnitMoves({
    moves,
    toLocationId,
    assets: stored.map((asset) => ({
      id: asset.id,
      title: asset.title,
      type: asset.type,
      quantity: asset.quantity,
      placements: asset.assetLocations,
    })),
  });

  const titles = new Map(stored.map((asset) => [asset.id, asset.title]));
  const done: string[] = [];

  for (const move of toRun) {
    try {
      if (move.from === UNPLACED_SOURCE) {
        await placeUnplacedUnits({
          assetId: move.assetId,
          organizationId,
          userId,
          toLocationId,
          quantity: move.quantity,
        });
      } else {
        await moveAssetLocationUnits({
          assetId: move.assetId,
          organizationId,
          userId,
          fromLocationId: move.from,
          toLocationId,
          quantity: move.quantity,
        });
      }
      done.push(titles.get(move.assetId) ?? move.assetId);
    } catch (cause) {
      const reason =
        cause instanceof ShelfError ? cause.message : "The move failed.";
      throw new ShelfError({
        cause,
        message: done.length
          ? `${reason} Already moved: ${done.join(
              ", "
            )}. Remove those from the list before trying again.`
          : reason,
        label,
        status: cause instanceof ShelfError ? cause.status : 500,
        additionalData: { assetId: move.assetId, moved: done.length },
      });
    }
  }

  return { moved: toRun.length };
}
