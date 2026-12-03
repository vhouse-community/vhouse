export type ThemePreference = "system" | "light" | "dark";
export const themeStorageKey = "vhouse:theme";

export function readThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(themeStorageKey);
    if (stored === "light" || stored === "dark") return stored;
  } catch { /* Storage may be disabled; system mode still works. */ }
  return "system";
}

export function applyTheme(preference: ThemePreference) {
  let theme = preference === "light" ? "light" : "dark";
  if (preference === "system") {
    try { if (window.matchMedia("(prefers-color-scheme: light)").matches) theme = "light"; } catch { /* Dark fallback. */ }
  }
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#f7f8f2" : "#090a0c");
}

// Runs in the document head before content paints; never includes user input.
export const themeBootScript = `(function(){var p="system",t="dark";try{var s=localStorage.getItem("vhouse:theme");if(s==="light"||s==="dark")p=s}catch(e){}if(p==="light")t="light";else if(p==="system"){try{if(window.matchMedia("(prefers-color-scheme: light)").matches)t="light"}catch(e){}}document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t==="light"?"#f7f8f2":"#090a0c")})();`;
