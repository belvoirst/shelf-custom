/**
 * Direct calls to the Supabase Auth REST API, for the endpoints the
 * supabase-js client does not wrap (two-factor factors, passkeys).
 */
import { SUPABASE_ANON_PUBLIC, SUPABASE_URL } from "~/utils/env";
import type { ErrorLabel } from "~/utils/error";
import { ShelfError } from "~/utils/error";

const label: ErrorLabel = "Auth";

/**
 * Maps an Auth status onto one ShelfError accepts.
 *
 * @param status - HTTP status from Supabase Auth
 */
function toShelfStatus(status: number) {
  if (status === 401 || status === 403 || status === 404 || status === 429) {
    return status;
  }
  return status >= 500 ? 500 : 400;
}

/**
 * Calls Supabase Auth, as the signed-in member when `accessToken` is given.
 * A refusal becomes a ShelfError carrying Auth's own message.
 *
 * @param path - Path under `/auth/v1`
 * @param init - Method, JSON body and the member's access token
 */
export async function authRequest<T>(
  path: string,
  init: {
    method: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    accessToken?: string;
  }
): Promise<T> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_PUBLIC,
    "content-type": "application/json",
  };
  if (init.accessToken) headers.Authorization = `Bearer ${init.accessToken}`;

  const response = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    method: init.method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  const json = text ? (JSON.parse(text) as unknown) : null;
  if (!response.ok) {
    const body = json as { msg?: string; message?: string } | null;
    throw new ShelfError({
      cause: null,
      message:
        body?.msg ??
        body?.message ??
        `Auth request failed (${response.status})`,
      label,
      status: toShelfStatus(response.status),
      additionalData: { path },
      shouldBeCaptured: response.status >= 500,
    });
  }
  return json as T;
}

/**
 * Reads the claims of an access token. The token comes from the signed
 * session cookie or straight from Supabase Auth, so it is not re-verified.
 *
 * @param accessToken - The member's access token
 */
export function readTokenClaims(accessToken: string): {
  aal?: string;
  amr?: { method?: string }[];
} {
  try {
    const part = accessToken.split(".")[1];
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    return {};
  }
}
