# About this fork

This is a modified version of [Shelf.nu](https://github.com/Shelf-nu/shelf.nu),
licensed under the GNU AGPL v3 like the original (see `LICENSE`). The first
commit here is upstream Shelf.nu at commit
`aa5259ed21a54a5cbc1b0566d81cf4a524ff7dc9`, unchanged; the commits after it
hold every change.

It is built into a self-hosted, all-in-one container image.

## What is changed

- **Light and dark theme.** Colours are CSS variables
  (`apps/webapp/app/styles/theme-vars.css`, `tailwind.config.ts`), with a
  Light / Dark / System switch in the sidebar user menu.
- **Replaceable branding.** Logos, favicon, app icon and login picture load
  from fixed `/brand/...` URLs, which the container serves from a folder on
  the server. The product name comes from the `BRAND_NAME` environment
  variable.
- **More image sources.** The image field of assets, kits, asset models and
  locations can take a photo with the device camera, download an image from a
  web address (`api+/image-from-url.ts`, which refuses private and reserved
  network addresses), or open a Google Images search for the item's name.
- **Readable badges and calendar entries** on the dark theme.
- **Two-factor authentication** with an authenticator app (Account >
  Security). Members who turn it on must enter a code after signing in before
  any other page opens (`server/middleware.ts`,
  `app/modules/auth/two-factor.server.ts`). The mobile API refuses their
  tokens unless they passed the code step.
- **Passkeys.** Members add passkeys under Account > Security and sign in
  with them from the login page (`app/modules/auth/passkey.server.ts`,
  `api+/passkeys.ts`, `api+/passkey-login.ts`). Supabase Auth stores and
  checks them; a passkey sign-in is accepted only when the device checked a
  fingerprint, face or PIN, and then counts as two-factor. On when the server
  runs with `PASSKEYS_ENABLED=true`.
- **Sign-in on plain http addresses.** Cookies carry the `Secure` flag only
  when `SERVER_URL` is https (`server/secure-cookies.ts`), so a server reached
  as `http://<local IP>` keeps people signed in.
