/**
 * The name shown in browser tab titles and auth pages. Set with the BRAND_NAME
 * environment variable; falls back to "shelf.nu".
 */
export const brandName = (): string => {
  const value =
    typeof window !== "undefined"
      ? (window as unknown as { env?: { BRAND_NAME?: string } }).env
          ?.BRAND_NAME
      : process.env.BRAND_NAME;
  return value && value.trim() ? value.trim() : "shelf.nu";
};

/** Small helper that appends the brand name to the current route meta title */
export const appendToMetaTitle = (title: string | null | undefined) =>
  `${title ? title : "Not found"} | ${brandName()}`;
