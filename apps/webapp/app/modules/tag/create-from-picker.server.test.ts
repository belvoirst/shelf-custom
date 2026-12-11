/**
 * Creating a tag from the asset tags picker.
 *
 * @see {@link file://./create-from-picker.server.ts}
 */
import { TagUseFor } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "~/database/db.server";
import { findOrCreateAssetTag } from "./create-from-picker.server";
import { createTag } from "./service.server";

// why: the lookup reads Postgres; each case supplies the stored tag, if any
vi.mock("~/database/db.server", () => ({
  db: { tag: { findFirst: vi.fn() } },
}));

// why: createTag writes the row; this module only decides whether to call it
vi.mock("./service.server", () => ({ createTag: vi.fn() }));

const args = { organizationId: "org-1", userId: "user-1" };

describe("findOrCreateAssetTag", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("creates a tag usable everywhere when no tag has the name", async () => {
    vi.mocked(db.tag.findFirst).mockResolvedValue(null);
    vi.mocked(createTag).mockResolvedValue({
      id: "tag-new",
      name: "Rigging",
    } as Awaited<ReturnType<typeof createTag>>);

    const tag = await findOrCreateAssetTag({ ...args, name: "  Rigging " });

    expect(tag).toEqual({ id: "tag-new", name: "Rigging", created: true });
    expect(createTag).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Rigging", useFor: [], ...args })
    );
  });

  it("returns the existing tag when the name matches, case ignored", async () => {
    vi.mocked(db.tag.findFirst).mockResolvedValue({
      id: "tag-1",
      name: "Lighting",
      useFor: [TagUseFor.ASSET],
    } as never);

    const tag = await findOrCreateAssetTag({ ...args, name: "lighting" });

    expect(tag).toEqual({ id: "tag-1", name: "Lighting", created: false });
    expect(createTag).not.toHaveBeenCalled();
    expect(db.tag.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId: "org-1",
          name: { equals: "lighting", mode: "insensitive" },
        },
      })
    );
  });

  it("refuses a name taken by a tag limited to other things", async () => {
    vi.mocked(db.tag.findFirst).mockResolvedValue({
      id: "tag-2",
      name: "Crew",
      useFor: [TagUseFor.BOOKING],
    } as never);

    await expect(
      findOrCreateAssetTag({ ...args, name: "Crew" })
    ).rejects.toMatchObject({ status: 400 });
    expect(createTag).not.toHaveBeenCalled();
  });

  it("refuses a blank name", async () => {
    await expect(
      findOrCreateAssetTag({ ...args, name: "   " })
    ).rejects.toMatchObject({ status: 400 });
    expect(db.tag.findFirst).not.toHaveBeenCalled();
  });
});
