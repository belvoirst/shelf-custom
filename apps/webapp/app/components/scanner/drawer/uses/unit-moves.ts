/**
 * Unit moves for quantity-tracked assets in the scanner's "Update location"
 * drawer.
 *
 * A quantity-tracked asset is placed per location with a unit count, so moving
 * one needs a source (a location holding some of its units, or its unplaced
 * pool) and a number of units. These pure functions work out the sources a
 * scanned asset offers and the move a row stands for, from the row's scanned
 * data and the operator's choice. The drawer, its blockers and its save all
 * read the move from {@link resolveUnitMove}, so they cannot disagree.
 *
 * Only manual placements (`assetKitId` null) are sources. A kit's slice of an
 * asset sits on a separate axis and moves with the kit, so it neither counts
 * as placed here nor can be moved from here: the unplaced pool is the total
 * less the manual placements, as `placeUnplacedUnits` computes it.
 *
 * @see {@link file://./update-location-drawer.tsx}
 * @see {@link file://./location-scan-blockers.tsx}
 * @see {@link file://./../../../../modules/asset/scan-unit-moves.server.ts}
 */

/** The source id that stands for the asset's unplaced units. */
export const UNPLACED_SOURCE = "unplaced";

/** One place a row's units can be moved from. */
export type UnitSource = {
  /** A location id, or {@link UNPLACED_SOURCE}. */
  id: string;
  /** The location's name, or "Not placed". */
  name: string;
  /** Units there that this drawer can move. */
  units: number;
};

/** What the operator picked on a row; absent until they change a field. */
export type UnitMoveChoice = {
  from: string;
  /** `NaN` while the count box is empty. */
  quantity: number;
};

/** The move a quantity-tracked row stands for. */
export type UnitMove = {
  assetId: string;
  from: string;
  quantity: number;
  /** Units at the source, the most this row can move. */
  available: number;
};

/** The scanned asset fields the sources are read from. */
export type UnitMoveAsset = {
  id: string;
  quantity: number | null;
  assetLocations: {
    quantity?: number | null;
    assetKitId?: string | null;
    location: { id: string; name: string };
  }[];
};

/**
 * Where a quantity-tracked asset's units can be moved from: each location
 * holding a manual placement, most units first, then its unplaced pool when
 * it has one.
 *
 * @param asset - The scanned asset
 * @returns The sources; empty when the asset has no units
 */
export function unitSourcesOf(asset: UnitMoveAsset): UnitSource[] {
  const placed = asset.assetLocations
    .filter((row) => !row.assetKitId && (row.quantity ?? 0) > 0)
    .map((row) => ({
      id: row.location.id,
      name: row.location.name,
      units: row.quantity ?? 0,
    }))
    .sort((a, b) => b.units - a.units);

  const placedTotal = placed.reduce((sum, source) => sum + source.units, 0);
  const unplaced = (asset.quantity ?? 0) - placedTotal;

  return unplaced > 0
    ? [...placed, { id: UNPLACED_SOURCE, name: "Not placed", units: unplaced }]
    : placed;
}

/**
 * The move a row stands for: the operator's source and count, or the first
 * source and every unit there until they pick something else. A choice whose
 * source the asset no longer offers falls back to the default.
 *
 * @param asset - The scanned asset
 * @param choice - The operator's pick for this row, if any
 * @returns The move, or `null` when the asset has nothing this drawer can move
 */
export function resolveUnitMove(
  asset: UnitMoveAsset,
  choice: UnitMoveChoice | undefined
): UnitMove | null {
  const sources = unitSourcesOf(asset);
  if (sources.length === 0) return null;

  const picked = choice
    ? sources.find((source) => source.id === choice.from)
    : undefined;
  const source = picked ?? sources[0];

  return {
    assetId: asset.id,
    from: source.id,
    quantity: picked && choice ? choice.quantity : source.units,
    available: source.units,
  };
}

/**
 * Whether a move's count can be sent: a whole number from 1 to the units at
 * its source.
 *
 * @param move - The row's move
 * @returns `true` when the count is valid
 */
export function hasValidUnitCount(move: UnitMove): boolean {
  return (
    Number.isInteger(move.quantity) &&
    move.quantity >= 1 &&
    move.quantity <= move.available
  );
}
