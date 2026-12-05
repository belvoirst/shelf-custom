/**
 * Downloads an image from a user-supplied web address, for
 * `api+/image-from-url.ts`.
 * Browsers cannot read most third-party images themselves (CORS), which is
 * why this runs on the server.
 *
 * The server fetches an address the user chose, so it must never reach the
 * instance's own network:
 * - only http and https;
 * - every address a host resolves to is checked against private, loopback,
 *   link-local and reserved ranges, inside the connection's own DNS lookup,
 *   so a host cannot pass the check and then resolve somewhere else;
 * - redirects are followed by hand, at most MAX_REDIRECTS, each re-checked;
 * - the response must be PNG, JPEG or WebP and at most the asset image limit.
 */
import { lookup as dnsLookup } from "node:dns";
import { BlockList, isIP } from "node:net";
import type { LookupFunction } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { ASSET_MAX_IMAGE_UPLOAD_SIZE } from "~/utils/constants";
import { ShelfError } from "~/utils/error";

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 10_000;
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Address ranges the server must never connect to for a user's URL. */
const BLOCKED = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  BLOCKED.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  BLOCKED.addSubnet(net, prefix, "ipv6");
}

/**
 * Whether an IP address is one the server may connect to.
 *
 * @param address - IPv4 or IPv6 address
 */
function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  // IPv4-mapped IPv6 (::ffff:10.0.0.1) is checked as the IPv4 it carries.
  const mapped = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return !BLOCKED.check(mapped[1], "ipv4");
  return !BLOCKED.check(address, family === 4 ? "ipv4" : "ipv6");
}

/** DNS lookup for the agent: refuses a host that resolves to a blocked address. */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = addresses as unknown as { address: string; family: number }[];
    const blocked = list.find((a) => !isPublicAddress(a.address));
    if (blocked || list.length === 0) {
      return callback(
        Object.assign(new Error("Blocked address"), { code: "EBLOCKED" }),
        "",
        0
      );
    }
    if ((options as { all?: boolean }).all) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (callback as any)(null, list);
    }
    return callback(null, list[0].address, list[0].family);
  });
};

const agent = new Agent({ connect: { lookup: safeLookup } });

/**
 * Throws a 400 the image field can show to the user.
 *
 * @param message - What went wrong, in the user's words
 */
function refuse(message: string): never {
  throw new ShelfError({
    cause: null,
    message,
    label: "Assets",
    status: 400,
    shouldBeCaptured: false,
  });
}

/**
 * Checks one URL before it is requested.
 *
 * @param url - The address to check
 */
function assertAllowedUrl(url: URL) {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    refuse("Only http and https addresses can be used.");
  }
  if (url.username || url.password) {
    refuse("Addresses with a username or password cannot be used.");
  }
  // A literal IP skips DNS, so the agent's lookup never sees it.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) {
    refuse("That address points to a private network.");
  }
}

/**
 * Reads the body, stopping as soon as it passes the size limit.
 *
 * @param body - Response body stream
 */
async function readLimited(body: ReadableStream<Uint8Array>) {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of body) {
    total += chunk.byteLength;
    if (total > ASSET_MAX_IMAGE_UPLOAD_SIZE) {
      refuse("That image is larger than 8 MB.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Downloads the image at `rawUrl`, following the rules at the top of this file.
 * Throws a 400 ShelfError with a message for the user when it cannot.
 *
 * @param rawUrl - Address the user pasted
 * @returns The image as a response with its content type
 */
export async function downloadImageFromUrl(rawUrl: string): Promise<Response> {
  let url = new URL(rawUrl);
  const signal = AbortSignal.timeout(TIMEOUT_MS);

  for (let hop = 0; ; hop++) {
    assertAllowedUrl(url);
    const response = await undiciFetch(url, {
      dispatcher: agent,
      redirect: "manual",
      signal,
      headers: { accept: ALLOWED_TYPES.join(",") },
    }).catch((cause: unknown) => {
      const blocked =
        cause instanceof Error &&
        (cause.cause as { code?: string } | undefined)?.code === "EBLOCKED";
      refuse(
        blocked
          ? "That address points to a private network."
          : "Could not download that image. Check the address and try again."
      );
    });

    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      if (hop >= MAX_REDIRECTS) refuse("That address redirects too often.");
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }

    if (!response.ok || !response.body) {
      await response.body?.cancel();
      refuse(`The image could not be downloaded (${response.status}).`);
    }

    const type = (response.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (!ALLOWED_TYPES.includes(type)) {
      await response.body.cancel();
      refuse("That address is not a PNG, JPG or WebP image.");
    }

    const declared = Number(response.headers.get("content-length"));
    if (declared > ASSET_MAX_IMAGE_UPLOAD_SIZE) {
      await response.body.cancel();
      refuse("That image is larger than 8 MB.");
    }

    const bytes = await readLimited(
      response.body as ReadableStream<Uint8Array>
    );
    return new Response(bytes, {
      headers: {
        "content-type": type,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }
}
