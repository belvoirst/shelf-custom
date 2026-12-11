/**
 * Creates a tag from a tags picker by name, through
 * `POST /api/tags/create-from-picker`, and returns it in the picker's shape
 * so it can be selected straight away.
 *
 * @see {@link file://../../routes/api+/tags.create-from-picker.ts}
 * @see {@link file://./tags-autocomplete.tsx}
 */
import type { Tag } from "react-tag-autocomplete";

/** What the route answers: the tag, or the error payload of a refusal. */
type CreateTagResponse = {
  tag?: { id: string; name: string } | null;
  error?: { message?: string } | null;
};

/**
 * Asks the server for the asset tag with this name, creating it if needed.
 *
 * @param name - The typed tag name
 * @returns The tag as a picker item: its name as label, its id as value
 * @throws {Error} With the server's message when the tag cannot be created
 */
export async function createTagFromPicker(name: string): Promise<Tag> {
  const body = new FormData();
  body.set("name", name);

  let response: Response;
  try {
    response = await fetch("/api/tags/create-from-picker", {
      method: "POST",
      body,
    });
  } catch {
    throw new Error("Could not reach the server. Check the connection.");
  }

  const result = (await response
    .json()
    .catch(() => null)) as CreateTagResponse | null;

  if (!response.ok || !result?.tag) {
    throw new Error(result?.error?.message || "Could not create the tag.");
  }
  return { label: result.tag.name, value: result.tag.id };
}
