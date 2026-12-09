import { useState } from "react";
import { applyTheme, currentTheme, storeTheme, type Theme } from "../lib/theme";

/** Switches between the dark (default) and light theme and remembers the choice. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const next: Theme = theme === "dark" ? "light" : "dark";

  function toggle() {
    applyTheme(next);
    storeTheme(next);
    setTheme(next);
  }

  return (
    <button type="button" className="button-ghost theme-toggle" onClick={toggle}>
      <span aria-hidden="true">{next === "light" ? "☀" : "☾"}</span>
      Switch to {next} theme
    </button>
  );
}
