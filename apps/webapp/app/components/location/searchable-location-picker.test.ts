/**
 * What the Manage placements search box matches.
 *
 * @see {@link file://./searchable-location-picker.tsx}
 */
import { describe, expect, it } from "vitest";
import { filterLocationsByName } from "./searchable-location-picker";

const rooms = [
  { id: "cmx8abc", name: "Store Room" },
  { id: "loc2", name: "Stage" },
  { id: "loc3", name: "Test Room 27" },
];

describe("filterLocationsByName", () => {
  it("matches the typed words anywhere in the name, case ignored", () => {
    expect(filterLocationsByName(rooms, "room").map((r) => r.name)).toEqual([
      "Store Room",
      "Test Room 27",
    ]);
    expect(filterLocationsByName(rooms, "27").map((r) => r.name)).toEqual([
      "Test Room 27",
    ]);
    expect(filterLocationsByName(rooms, "STAGE")).toHaveLength(1);
  });

  it("never matches on the id", () => {
    expect(filterLocationsByName(rooms, "cmx8")).toEqual([]);
  });

  it("shows everything while the search is blank", () => {
    expect(filterLocationsByName(rooms, "  ")).toEqual(rooms);
  });
});
