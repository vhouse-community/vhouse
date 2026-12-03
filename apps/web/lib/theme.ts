export type ThemeMode = "light" | "dark";
export const themeStorageKey = "vhouse:theme";

export function readThemePreference(): ThemeMode {
  try {
    const stored = localStorage.getItem(themeStorageKey);
    if (stored === "light" || stored === "dark") return stored;
  } catch { /* Storage may be disabled; use the default theme. */ }
  return "dark";
}

export function applyTheme(theme: ThemeMode) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#f7f8f2" : "#090a0c");
}

// Runs in the document head before content paints; never includes user input.
export const themeBootScript = `(function(){var t="dark";try{var s=localStorage.getItem("vhouse:theme");if(s==="light"||s==="dark")t=s}catch(e){}document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t==="light"?"#f7f8f2":"#090a0c")})();`;
