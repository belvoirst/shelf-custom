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
- **Embedding in an iframe.** `FRAME_ANCESTORS` lists the sites allowed to
  show the app in a frame (`server/security-headers.ts`). When set, an
  enforcing `Content-Security-Policy: frame-ancestors` replaces
  `X-Frame-Options: DENY`; when empty, every frame stays blocked.
- **Scanner on phones.** The Scanner / Camera switch shows on every screen
  size, so a Bluetooth or USB barcode scanner works on a phone
  (`app/components/scanner/code-scanner.tsx`). Tabs use the theme's grey
  scale, so the selected tab stays readable in dark mode.
- **Moving quantity-tracked assets from the scanner.** In "Update location",
  each quantity-tracked row picks where its units come from and how many move
  (`drawer/uses/unit-moves.ts`). The save moves them through
  `api+/assets.scan-move-units.ts` and
  `app/modules/asset/scan-unit-moves.server.ts`, which check every move first
  and then use the asset page's own move services.
- **Searchable locations in Manage placements.** Each placement row picks its
  location from a searchable, scrolling list of every workspace location
  (`app/components/location/searchable-location-picker.tsx`); the route loads
  all of them rather than the first 12.
- **Creating tags from the asset form.** Typing a name no tag has offers
  "Create tag: <name>" in the asset form's tags box
  (`app/modules/tag/create-from-picker.server.ts`,
  `api+/tags.create-from-picker.ts`); a tag with that name is reused instead.
  The box searches every asset tag on the server as you type.
- **Scanner box keeps the phone keyboard hidden.** On touch screens the
  scanner mode input sets `inputMode="none"`, so handheld scanner keystrokes
  arrive without the on-screen keyboard covering the page. A "Show keyboard"
  button under the input turns it on for typing
  (`app/components/scanner/code-scanner.tsx`).
- **Guest link for view-only lookups.** Setting `GUEST_ACCESS_KEY` and
  `GUEST_ACCESS_EMAIL` turns on `/guest/<key>`, which signs the visitor into
  one shared account (invite it with the Base role) for 1.5 hours. Guest
  sessions refuse every change, send pages outside the asset register (and
  any booking page) back to Assets, and blank asset values in every database
  result. The guest's roles are marked view-only (`isViewOnly` in
  `app/utils/permissions/member-roles.ts`), so every edit and booking button,
  the Bookings and Audits menus and the kit total value are hidden. Changing the key
  ends every guest session (`server/middleware.ts` `guestGuard`,
  `app/modules/auth/guest-access.server.ts`, `app/routes/guest.$key.tsx`,
  `packages/database/src/client.ts` `runWithAssetValuesHidden`).
