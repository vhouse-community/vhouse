"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { NavigationItem } from "./navigation-sections";

const CupVisibility = createContext(true);

export function CupVisibilityProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <CupVisibility.Provider value={enabled}>{children}</CupVisibility.Provider>;
}

/** Drops the cup from menus while it is switched off in the admin panel. */
export function useVisibleGroups<T extends { items: NavigationItem[] }>(groups: T[]) {
  const enabled = useContext(CupVisibility);
  return enabled ? groups : groups.map(group => ({ ...group, items: group.items.filter(item => item.href !== "/vibe") }));
}
