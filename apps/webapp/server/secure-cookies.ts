/**
 * Whether cookies carry the `Secure` flag.
 *
 * Browsers drop `Secure` cookies on plain `http://` addresses other than
 * localhost, so a self-hosted server reached as `http://192.168.1.50:3000`
 * could never keep anyone signed in. The flag is therefore set in production
 * unless the server's own address (`SERVER_URL`) is `http://`.
 *
 * Every server-set cookie reads its `secure` option from here; the
 * browser-set filter cookie (`~/hooks/search-params`) checks the page's
 * protocol instead.
 */
export function shouldUseSecureCookies(): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  return !(process.env.SERVER_URL ?? "").trim().startsWith("http://");
}
