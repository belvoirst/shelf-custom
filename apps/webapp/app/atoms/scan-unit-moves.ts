/**
 * The operator's picks for quantity-tracked rows in the scanner's "Update
 * location" drawer: where each asset's units come from and how many move.
 *
 * Keyed by asset id. A row with no entry uses its default move (see
 * `resolveUnitMove`), so a stale entry for an asset no longer in the list
 * changes nothing.
 *
 * @see {@link file://./../components/scanner/drawer/uses/unit-moves.ts}
 */
import { atom } from "jotai";
import type { UnitMoveChoice } from "~/components/scanner/drawer/uses/unit-moves";

/** Per-asset unit move picks. */
export const scanUnitMovesAtom = atom<Record<string, UnitMoveChoice>>({});
