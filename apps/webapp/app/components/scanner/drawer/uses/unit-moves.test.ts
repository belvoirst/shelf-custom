/**
 * The sources a quantity-tracked scanned asset offers, and the move a row
 * stands for before and after the operator picks.
 *
 * @see {@link file://./unit-moves.ts}
 */
import { describe, expect, it } from "vitest";
import type { UnitMoveAsset } from "./unit-moves";
import {
  hasValidUnitCount,
  resolveUnitMove,
  UNPLACED_SOURCE,
  unitSourcesOf,
} from "./unit-moves";

/** 40 chairs: 25 in the store, 10 on stage, 3 in a kit, 5 unplaced. */
const chairs: UnitMoveAsset = {
  id: "chairs",
  quantity: 40,
  assetLocations: [
    {
      quantity: 10,
      assetKitId: null,
      location: { id: "stage", name: "Stage" },
    },
    {
      quantity: 25,
      assetKitId: null,
      location: { id: "store", name: "Store" },
    },
    { quantity: 3, assetKitId: "ak1", location: { id: "van", name: "Van" } },
  ],
};

describe("unitSourcesOf", () => {
  it("lists manual placements, most units first, then the unplaced pool", () => {
    // Kit-driven rows are left out, and do not count towards the placed
    // total: the location axis sums manual rows only.
    expect(unitSourcesOf(chairs)).toEqual([
      { id: "store", name: "Store", units: 25 },
      { id: "stage", name: "Stage", units: 10 },
      { id: UNPLACED_SOURCE, name: "Not placed", units: 5 },
    ]);
  });

  it("counts a kit's units as unplaced, and offers nothing with no units", () => {
    expect(
      unitSourcesOf({
        id: "tape",
        quantity: 3,
        assetLocations: [
          { quantity: 3, assetKitId: "ak1", location: { id: "v", name: "V" } },
        ],
      })
    ).toEqual([
      // 3 units in a kit, 0 manual: the location axis sees them as unplaced.
      { id: UNPLACED_SOURCE, name: "Not placed", units: 3 },
    ]);
    expect(
      unitSourcesOf({ id: "none", quantity: 0, assetLocations: [] })
    ).toEqual([]);
  });
});

describe("resolveUnitMove", () => {
  it("defaults to every unit at the fullest place", () => {
    expect(resolveUnitMove(chairs, undefined)).toEqual({
      assetId: "chairs",
      from: "store",
      quantity: 25,
      available: 25,
    });
  });

  it("uses the operator's source and count", () => {
    expect(resolveUnitMove(chairs, { from: "stage", quantity: 4 })).toEqual({
      assetId: "chairs",
      from: "stage",
      quantity: 4,
      available: 10,
    });
  });

  it("falls back to the default when the picked source is gone", () => {
    expect(resolveUnitMove(chairs, { from: "gone", quantity: 4 })?.from).toBe(
      "store"
    );
  });
});

describe("hasValidUnitCount", () => {
  it("accepts a whole number from 1 to the units at the source", () => {
    const move = { assetId: "c", from: "s", available: 10 };
    expect(hasValidUnitCount({ ...move, quantity: 1 })).toBe(true);
    expect(hasValidUnitCount({ ...move, quantity: 10 })).toBe(true);
    for (const quantity of [0, 11, 1.5, Number.NaN]) {
      expect(hasValidUnitCount({ ...move, quantity })).toBe(false);
    }
  });
});
