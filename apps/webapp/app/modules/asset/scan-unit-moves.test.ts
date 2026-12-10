/**
 * The checks every scanned unit move passes before any of them runs.
 *
 * @see {@link file://./scan-unit-moves.server.ts}
 */
import { AssetType } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import type { StoredUnitAsset } from "./scan-unit-moves.server";

// why: the module imports the database client and the asset services, which
// need a database; the check under test is pure.
vi.mock("~/database/db.server", () => ({ db: {} }));
vi.mock("./service.server", () => ({
  moveAssetLocationUnits: vi.fn(),
  placeUnplacedUnits: vi.fn(),
}));

const { checkScanUnitMoves } = await import("./scan-unit-moves.server");

/** 30 chairs: 20 in the store, 10 unplaced. */
const chairs: StoredUnitAsset = {
  id: "chairs",
  title: "Chairs",
  type: AssetType.QUANTITY_TRACKED,
  quantity: 30,
  placements: [{ locationId: "store", quantity: 20 }],
};

describe("checkScanUnitMoves", () => {
  it("passes moves within what each source holds", () => {
    const moves = [{ assetId: "chairs", from: "store", quantity: 20 }];
    expect(
      checkScanUnitMoves({ moves, assets: [chairs], toLocationId: "stage" })
    ).toEqual(moves);
    expect(
      checkScanUnitMoves({
        moves: [{ assetId: "chairs", from: "unplaced", quantity: 10 }],
        assets: [chairs],
        toLocationId: "stage",
      })
    ).toHaveLength(1);
  });

  it("drops a move whose source is the destination", () => {
    expect(
      checkScanUnitMoves({
        moves: [{ assetId: "chairs", from: "store", quantity: 5 }],
        assets: [chairs],
        toLocationId: "store",
      })
    ).toEqual([]);
  });

  it("refuses more units than the source holds", () => {
    expect(() =>
      checkScanUnitMoves({
        moves: [{ assetId: "chairs", from: "unplaced", quantity: 11 }],
        assets: [chairs],
        toLocationId: "stage",
      })
    ).toThrow(/only 10 unit/);
    expect(() =>
      checkScanUnitMoves({
        moves: [{ assetId: "chairs", from: "stage", quantity: 1 }],
        assets: [chairs],
        toLocationId: "store",
      })
    ).toThrow(/no units there/);
  });

  it("refuses an asset from another workspace, a whole asset, or a repeat", () => {
    expect(() =>
      checkScanUnitMoves({
        moves: [{ assetId: "elsewhere", from: "store", quantity: 1 }],
        assets: [chairs],
        toLocationId: "stage",
      })
    ).toThrow(/not found/);
    expect(() =>
      checkScanUnitMoves({
        moves: [{ assetId: "chairs", from: "store", quantity: 1 }],
        assets: [{ ...chairs, type: AssetType.INDIVIDUAL }],
        toLocationId: "stage",
      })
    ).toThrow(/not quantity-tracked/);
    expect(() =>
      checkScanUnitMoves({
        moves: [
          { assetId: "chairs", from: "store", quantity: 1 },
          { assetId: "chairs", from: "unplaced", quantity: 1 },
        ],
        assets: [chairs],
        toLocationId: "stage",
      })
    ).toThrow(/twice/);
  });
});
