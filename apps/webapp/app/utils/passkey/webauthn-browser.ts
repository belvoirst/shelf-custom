/**
 * Browser side of passkeys: turns the JSON options from Supabase Auth into
 * the objects `navigator.credentials` takes, and the credential it returns
 * back into JSON. Binary fields travel as base64url text both ways.
 *
 * Written out by hand rather than with `PublicKeyCredential.parse*FromJSON`
 * and `credential.toJSON()`, which browsers at the supported floor
 * (Safari 15.4) do not have.
 *
 * @see {@link file://./../../modules/auth/passkey.server.ts}
 */

type JsonOptions = Record<string, unknown>;

/** Decodes base64url text into bytes. */
function fromBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** Encodes bytes as base64url text without padding. */
function toBase64Url(
  value: ArrayBuffer | null | undefined
): string | undefined {
  if (!value) return undefined;
  const bytes = new Uint8Array(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i]);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Supabase may wrap the options in `{ publicKey: ... }`. */
function unwrap(options: JsonOptions): JsonOptions {
  return (options.publicKey as JsonOptions | undefined) ?? options;
}

/** Converts a list of `{ id, type, transports }` descriptors. */
function descriptors(list: unknown) {
  if (!Array.isArray(list)) return undefined;
  return list.map(
    (item: { id: string; type: string; transports?: string[] }) => ({
      ...item,
      id: fromBase64Url(item.id),
      type: "public-key" as const,
      transports: item.transports as AuthenticatorTransport[] | undefined,
    })
  );
}

/** Whether this browser can use passkeys at all. */
export function browserSupportsPasskeys() {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential === "function" &&
    typeof navigator.credentials?.create === "function"
  );
}

/**
 * Creates a passkey from Supabase's registration options.
 *
 * @param options - `options` from `/passkeys/registration/options`
 * @returns The new credential, as JSON for Supabase
 */
export async function createPasskey(options: JsonOptions) {
  const o = unwrap(options);
  const user = o.user as { id: string; name: string; displayName: string };
  const publicKey = {
    ...o,
    challenge: fromBase64Url(o.challenge as string),
    user: { ...user, id: fromBase64Url(user.id) },
    excludeCredentials: descriptors(o.excludeCredentials),
  } as unknown as PublicKeyCredentialCreationOptions;

  const credential = (await navigator.credentials.create({
    publicKey,
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("No passkey was created.");

  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      attestationObject: toBase64Url(response.attestationObject),
      transports:
        typeof response.getTransports === "function"
          ? response.getTransports()
          : undefined,
    },
  };
}

/**
 * Signs in with a passkey using Supabase's authentication options. The
 * device must check a fingerprint, face or PIN, which Shelf requires.
 *
 * @param options - `options` from `/passkeys/authentication/options`
 * @returns The signed assertion, as JSON for Supabase
 */
export async function getPasskeyAssertion(options: JsonOptions) {
  const o = unwrap(options);
  const publicKey = {
    ...o,
    challenge: fromBase64Url(o.challenge as string),
    allowCredentials: descriptors(o.allowCredentials),
    userVerification: "required",
  } as unknown as PublicKeyCredentialRequestOptions;

  const credential = (await navigator.credentials.get({
    publicKey,
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("No passkey was chosen.");

  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      authenticatorData: toBase64Url(response.authenticatorData),
      signature: toBase64Url(response.signature),
      userHandle: toBase64Url(response.userHandle),
    },
  };
}

/**
 * Words for a failed passkey prompt. Cancelling is the common case and is
 * not an error the member needs explained.
 *
 * @param cause - What `navigator.credentials` threw
 */
export function passkeyErrorMessage(cause: unknown) {
  const name = (cause as { name?: string } | null)?.name;
  if (name === "NotAllowedError" || name === "AbortError") {
    return "The passkey prompt was closed. Try again when you are ready.";
  }
  if (name === "InvalidStateError") {
    return "This device already has a passkey for your account.";
  }
  if (name === "SecurityError") {
    return "Passkeys only work on this site's secure (https) address.";
  }
  return "Something went wrong with the passkey. Please try again.";
}
