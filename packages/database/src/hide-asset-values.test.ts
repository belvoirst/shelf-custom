/**
 * Tests for `hideAssetValues`, which blanks asset values in query results for
 * viewers who must not see them (the guest link).
 *
 * Run with `pnpm --filter @shelf/database test`.
 *
 * @see ./client.ts
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { Prisma } from "@prisma/client";

import { hideAssetValues } from "./client";

test("blanks the value of a single asset row", () => {
  const row = { id: "a1", name: "Camera", valuation: 12_359 };
  assert.deepEqual(hideAssetValues(row), {
    id: "a1",
    name: "Camera",
    valuation: null,
  });
});

test("blanks values in lists and nested relations", () => {
  const kit = {
    id: "k1",
    assetKits: [
      { quantity: 2, asset: { id: "a1", valuation: 100 } },
      { quantity: 1, asset: { id: "a2", valuation: null } },
    ],
  };
  hideAssetValues(kit);
  assert.equal(kit.assetKits[0].asset.valuation, null);
  assert.equal(kit.assetKits[1].asset.valuation, null);
  assert.equal(kit.assetKits[0].quantity, 2);
});

test("blanks the raw SQL column name too", () => {
  const rows = [{ assetId: "a1", assetValue: 50, assetQuantity: 3 }];
  hideAssetValues(rows);
  assert.equal(rows[0].assetValue, null);
  assert.equal(rows[0].assetQuantity, 3);
});

test("leaves dates, decimals and scalars untouched", () => {
  const createdAt = new Date("2026-12-21T00:00:00Z");
  const price = new Prisma.Decimal("9.99");
  const row = { createdAt, price, count: 4 };
  hideAssetValues(row);
  assert.equal(row.createdAt, createdAt);
  assert.equal(row.price, price);
  assert.equal(row.count, 4);
  assert.equal(hideAssetValues(7), 7);
  assert.equal(hideAssetValues(null), null);
});
