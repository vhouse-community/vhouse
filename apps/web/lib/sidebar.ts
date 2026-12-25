export const sidebarStorageKey = "vhouse:sidebar";
export const sidebarGroupsStorageKey = "vhouse:sidebar-groups";
/** Opens the phone menu from a page that replaces the site header, such as Explore. */
export const openMenuEvent = "vhouse:open-menu";

export function setSidebarCollapsed(collapsed: boolean) {
  if (collapsed) document.documentElement.dataset.sidebar = "collapsed";
  else delete document.documentElement.dataset.sidebar;
  try { localStorage.setItem(sidebarStorageKey, collapsed ? "collapsed" : "expanded"); } catch { /* Keep this tab usable without storage. */ }
  // The page column changed width without the window changing size.
  window.dispatchEvent(new Event("resize"));
}

// Runs in the document head so a collapsed sidebar never flashes open; never includes user input.
export const sidebarBootScript = `(function(){try{if(localStorage.getItem("${sidebarStorageKey}")==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}})();`;
