/**
 * Tag Creation From The Asset Tags Picker
 *
 * Creates a tag from the name typed into the asset form's tags box, so a
 * member can add a tag without leaving the form. A tag with the same name
 * (case ignored) is returned instead of creating a second one, since the
 * picker may not have loaded it yet.
 *
 * @see {@link file://../../routes/api+/tags.create-from-picker.ts}
 * @see {@link file://../../components/multi-select/multi-select.tsx}
 */
import { TagUseFor } from "@prisma/client";
import type { Organization, User } from "@prisma/client";
import { db } from "~/database/db.server";
import { ShelfError } from "~/utils/error";
import { getRandomColor } from "~/utils/get-random-color";
import { createTag } from "./service.server";

/** The tag the picker adds, and whether this request created it. */
export type PickerTag = { id: string; name: string; created: boolean };

/**
 * Returns the workspace's asset tag with this name, creating it when none
 * exists. A new tag gets a random colour and no "use for" limit, the same
 * as a tag made on the Tags page with those fields left empty.
 *
 * @param args.name - The typed name; surrounding spaces are ignored
 * @param args.organizationId - The workspace the tag belongs to
 * @param args.userId - The member creating it, recorded as its creator
 * @returns The existing or new tag
 * @throws {ShelfError} 400 when the name is blank, or names a tag that is
 *   limited to other things than assets
 */
export async function findOrCreateAssetTag({
  name,
  organizationId,
  userId,
}: {
  name: string;
  organizationId: Organization["id"];
  userId: User["id"];
}): Promise<PickerTag> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new ShelfError({
      cause: null,
      message: "Type a name for the tag.",
      label: "Tag",
      status: 400,
      shouldBeCaptured: false,
    });
  }

  const existing = await db.tag.findFirst({
    where: { organizationId, name: { equals: trimmed, mode: "insensitive" } },
    select: { id: true, name: true, useFor: true },
  });

  if (existing) {
    // An empty "use for" list means the tag is usable everywhere.
    const usableOnAssets =
      existing.useFor.length === 0 || existing.useFor.includes(TagUseFor.ASSET);
    if (!usableOnAssets) {
      throw new ShelfError({
        cause: null,
        message: `A tag named "${existing.name}" already exists but is not used for assets. Change it on the Tags page to use it here.`,
        label: "Tag",
        status: 400,
        additionalData: { tagId: existing.id },
        shouldBeCaptured: false,
      });
    }
    return { id: existing.id, name: existing.name, created: false };
  }

  const tag = await createTag({
    name: trimmed,
    description: null,
    color: getRandomColor(),
    useFor: [],
    userId,
    organizationId,
  });
  return { id: tag.id, name: tag.name, created: true };
}
