import { forwardRef } from "react";
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { darkenColor } from "~/utils/color-contrast";
import { tw } from "~/utils/tw";

type TagProps = HTMLAttributes<HTMLSpanElement> & {
  children: ReactNode;
  color?: string;
  withDot?: boolean;
};

export const Tag = forwardRef<HTMLSpanElement, TagProps>(function Tag(
  { children, className, color, withDot = false, ...props },
  ref
) {
  const hasColor = Boolean(color);
  const finalTextColor = hasColor && color ? darkenColor(color, 0.5) : null;
  const finalBgColor = hasColor && color ? `${color}33` : null;

  return (
    <span
      ref={ref}
      className={tw(
        "inline-flex items-center rounded-2xl bg-gray-100 py-0.5 pl-1.5 text-[12px] font-medium text-gray-700",
        withDot ? " gap-1 pr-2" : "px-2",
        hasColor && "auto-color-badge",
        className
      )}
      style={
        hasColor
          ? {
              // Read by the dark theme (styles/theme-vars.css).
              ...({ "--badge-color": color } as CSSProperties),
              backgroundColor: finalBgColor ?? undefined,
              color: finalTextColor ?? undefined,
              mixBlendMode: "multiply",
            }
          : undefined
      }
      {...props}
    >
      {withDot ? (
        <span
          className="badge-dot size-1.5 rounded-full"
          style={{
            backgroundColor: finalTextColor ?? "currentColor",
          }}
        />
      ) : null}
      {children}
    </span>
  );
});
