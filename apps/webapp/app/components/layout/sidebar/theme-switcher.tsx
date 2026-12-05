import { useEffect, useState } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import type { ThemeChoice } from "~/utils/theme/theme";
import {
  getThemeChoice,
  resolveTheme,
  setThemeChoice,
} from "~/utils/theme/theme";
import { tw } from "~/utils/tw";

const OPTIONS: { value: ThemeChoice; label: string; Icon: typeof SunIcon }[] =
  [
    { value: "light", label: "Light", Icon: SunIcon },
    { value: "dark", label: "Dark", Icon: MoonIcon },
    { value: "system", label: "System", Icon: MonitorIcon },
  ];

/**
 * three-way theme switch (Light / Dark / System) for the user menu.
 */
export function ThemeSwitcher() {
  const [choice, setChoice] = useState<ThemeChoice>("system");

  useEffect(() => {
    setChoice(getThemeChoice());
  }, []);

  // While on "System", follow the OS when it switches between light and dark.
  useEffect(() => {
    if (choice !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () =>
      document.documentElement.setAttribute(
        "data-theme",
        resolveTheme("system")
      );
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [choice]);

  return (
    <div className="flex items-center justify-between gap-2 border-b border-gray-200 p-2 text-sm">
      <span>Theme</span>
      <div
        role="radiogroup"
        aria-label="Theme"
        className="flex rounded border border-gray-200 p-0.5"
      >
        {OPTIONS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={choice === value}
            title={label}
            onClick={(event) => {
              // Keep the menu open so the change can be seen
              event.preventDefault();
              event.stopPropagation();
              setThemeChoice(value);
              setChoice(value);
            }}
            className={tw(
              "flex items-center gap-1 rounded px-2 py-1 text-xs",
              choice === value
                ? "bg-gray-100 font-semibold text-gray-900"
                : "text-gray-500 hover:text-gray-900"
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
