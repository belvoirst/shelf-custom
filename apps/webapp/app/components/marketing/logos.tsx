import { config } from "~/config/shelf.config";
import { brandName } from "~/utils/append-to-meta-title";
import { tw } from "~/utils/tw";

/**
 * Every logo comes from /brand (the branding folder served by the
 * all-in-one container), in a light-theme and a dark-theme version.
 * `/brand/<name>-dark` falls back to the normal file when no dark one is given.
 */
function BrandImage({
  src,
  className,
}: {
  src: string;
  className?: string;
}) {
  const alt = `${brandName()} logo`;
  return (
    <>
      <img src={src} alt={alt} className={tw("brand-on-light", className)} />
      <img
        src={`${src}-dark`}
        alt={alt}
        aria-hidden="true"
        className={tw("brand-on-dark", className)}
      />
    </>
  );
}

/**
 * Logo shown in the sidebar: the symbol when minimized, the full logo otherwise
 */
export const ShelfSidebarLogo = ({ minimized }: { minimized: boolean }) => (
  <BrandImage
    src={minimized ? config.logoPath!.symbol : config.logoPath!.fullLogo}
    className="mx-1.5 inline h-[32px] max-w-[180px] object-contain object-left transition duration-150 ease-linear"
  />
);

/**
 * Logo shown in the header for mobile screen sizes
 */
export const ShelfMobileLogo = () => (
  <BrandImage
    src={config.logoPath!.fullLogo}
    className="h-full object-contain"
  />
);

/**
 * Symbol (square logo)
 */
export const ShelfSymbolLogo = ({ className }: { className?: string }) => (
  <BrandImage
    src={config.logoPath!.symbol}
    className={tw("mx-auto mb-2 size-12 object-contain", className)}
  />
);

/**
 * Full logo
 */
export const ShelfFullLogo = ({ className }: { className?: string }) => (
  <BrandImage
    src={config.logoPath!.fullLogo}
    className={tw("object-contain", className)}
  />
);
