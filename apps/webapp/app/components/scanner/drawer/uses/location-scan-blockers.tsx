/**
 * Blocker lists for the two location scanner drawers: adding scanned items to
 * one location (from the location's page), and moving scanned items to a
 * location picked in the drawer.
 *
 * Derived here, as pure functions of the scanned rows, so
 * `location-scan-blockers.test.tsx` can pin every blocker by its `id`. A drawer
 * component is impractical to mount in a test, and a blocker that never fires
 * lets a row through that the server then refuses, taking the whole batch with
 * it.
 *
 * Neither list blocks a kit over archived members: moving a kit leaves an
 * archived member's placement where it is and moves the rest.
 *
 * @see {@link file://./add-assets-to-location-drawer.tsx}
 * @see {@link file://./update-location-drawer.tsx}
 * @see {@link file://./../blockers-factory.tsx} renders what these return
 */

import type { ScanListItems } from "~/atoms/qr-scanner";
import { isQuantityTracked } from "~/modules/asset/utils";
import type { BlockerConfig } from "../blockers-factory";
import {
  archivedAssetIdsOf,
  archivedAssetsBlocker,
  assetsOf,
  errorQrIdsOf,
  invalidCodesBlocker,
  kitsOf,
  qrIdsForKitIds,
} from "./scan-blocker-helpers";
import type { ScanBlockerRemovers, ScanBlockers } from "./scan-blocker-helpers";
import type { UnitMoveChoice } from "./unit-moves";
import { hasValidUnitCount, resolveUnitMove } from "./unit-moves";

/** What the update-location drawer hands its builder. */
export type UpdateLocationBlockerArgs = ScanBlockerRemovers & {
  /** The scanned rows, keyed by the code that resolved them. */
  items: ScanListItems;
};

/** The update-location drawer also knows each quantity row's unit move. */
export type UpdateLocationWithUnitsBlockerArgs = UpdateLocationBlockerArgs & {
  /** The operator's picks for quantity-tracked rows, keyed by asset id. */
  unitMoves: Record<string, UnitMoveChoice>;
};

/** The add-to-location drawer also knows what the location already holds. */
export type AddToLocationBlockerArgs = UpdateLocationBlockerArgs & {
  /** Asset ids placed at this location, as the page loaded them. */
  locationAssetIds: ReadonlySet<string>;
  /** Kit ids at this location, as the page loaded them. */
  locationKitIds: ReadonlySet<string>;
};

/** Description shared by both drawers' archived blocker. */
const ARCHIVED_DESCRIPTION = "Archived assets can't be moved to a location.";

/**
 * Blockers for the drawer that adds scanned assets and kits to the location
 * whose page it sits on.
 *
 * An archived asset already at this location raises both
 * `assets-already-added` and `assets-archived`; resolving either drops the row.
 *
 * @param args - The scanned rows, the location's current contents and the
 *   removers
 * @returns The blocker configs, in display order
 */
export function buildAddToLocationBlockers({
  items,
  locationAssetIds,
  locationKitIds,
  removeAssetsFromList,
  removeItemsFromList,
}: AddToLocationBlockerArgs): ScanBlockers {
  const assets = assetsOf(items);
  const kits = kitsOf(items);
  const errorQrIds = errorQrIdsOf(items);

  const assetsAlreadyAddedIds = assets
    .filter((asset) => locationAssetIds.has(asset.id))
    .map((asset) => asset.id);

  const qrIdsOfAlreadyAddedKits = qrIdsForKitIds(
    items,
    kits.filter((kit) => locationKitIds.has(kit.id)).map((kit) => kit.id)
  );

  const blockerConfigs: BlockerConfig[] = [
    {
      id: "assets-already-added",
      condition: assetsAlreadyAddedIds.length > 0,
      count: assetsAlreadyAddedIds.length,
      message: (count: number) => (
        <>
          <strong>{`${count} asset${count > 1 ? "s are" : " is"}`}</strong>{" "}
          already added to this location.
        </>
      ),
      onResolve: () => removeAssetsFromList(assetsAlreadyAddedIds),
    },
    {
      id: "kits-already-added",
      condition: qrIdsOfAlreadyAddedKits.length > 0,
      count: qrIdsOfAlreadyAddedKits.length,
      message: (count: number) => (
        <>
          <strong>{`${count} kit${count > 1 ? "s are" : " is"}`}</strong>{" "}
          already added to this location.
        </>
      ),
      onResolve: () => removeItemsFromList(qrIdsOfAlreadyAddedKits),
    },
    archivedAssetsBlocker(
      archivedAssetIdsOf(assets),
      removeAssetsFromList,
      ARCHIVED_DESCRIPTION
    ),
    invalidCodesBlocker(errorQrIds, removeItemsFromList),
  ];

  return { blockerConfigs };
}

/**
 * Blockers for the drawer that moves scanned assets and kits to a location
 * picked in the drawer.
 *
 * A quantity-tracked row moves a number of units from one source (see
 * `unit-moves.ts`). Two states stop it:
 * - `units-nothing-to-move`: the asset has no units, placed or not;
 * - `units-invalid-count`: the count is not a whole number from 1 to the
 *   units at its source.
 * An archived one raises only `assets-archived`.
 *
 * @param args - The scanned rows, the unit move picks and the removers
 * @returns The blocker configs, in display order
 */
export function buildUpdateLocationBlockers({
  items,
  unitMoves,
  removeAssetsFromList,
  removeItemsFromList,
}: UpdateLocationWithUnitsBlockerArgs): ScanBlockers {
  const assets = assetsOf(items);
  const quantityRows = assets.filter(
    (asset) => !asset.archivedAt && isQuantityTracked(asset)
  );
  const nothingToMoveIds: string[] = [];
  const invalidCountIds: string[] = [];
  for (const asset of quantityRows) {
    const move = resolveUnitMove(asset, unitMoves[asset.id]);
    if (!move) {
      nothingToMoveIds.push(asset.id);
    } else if (!hasValidUnitCount(move)) {
      invalidCountIds.push(asset.id);
    }
  }

  const blockerConfigs: BlockerConfig[] = [
    archivedAssetsBlocker(
      archivedAssetIdsOf(assets),
      removeAssetsFromList,
      ARCHIVED_DESCRIPTION
    ),
    {
      id: "units-nothing-to-move",
      condition: nothingToMoveIds.length > 0,
      count: nothingToMoveIds.length,
      message: (count: number) => (
        <>
          <strong>{`${count} quantity-tracked asset${
            count > 1 ? "s have" : " has"
          }`}</strong>{" "}
          no units to move.
        </>
      ),
      description:
        "Set how many units the asset has on its page, or remove it from the list.",
      onResolve: () => removeAssetsFromList(nothingToMoveIds),
    },
    {
      id: "units-invalid-count",
      condition: invalidCountIds.length > 0,
      count: invalidCountIds.length,
      message: (count: number) => (
        <>
          <strong>{`${count} quantity-tracked asset${
            count > 1 ? "s need" : " needs"
          }`}</strong>{" "}
          a number of units to move.
        </>
      ),
      description:
        "Enter a whole number from 1 to the units at the chosen place, or remove the row.",
      onResolve: () => removeAssetsFromList(invalidCountIds),
    },
    invalidCodesBlocker(errorQrIdsOf(items), removeItemsFromList),
  ];

  return { blockerConfigs };
}
