"use client";

import { useTranslator } from "../ui/locale-provider";
import { ChatsCircleIcon, CompassIcon, FilmStripIcon, HouseIcon } from "@phosphor-icons/react";
import { NavigationMore } from "./navigation-more";
import { navigationGroups } from "./navigation-sections";
import Link from "../ui/locale-link";
import { useRouter } from "../../lib/locale-navigation";
import { startTransition, useOptimistic, type CSSProperties } from "react";

const destinations = [
  { href: "/", label: "Home", icon: HouseIcon },
  { href: "/projects", label: "Products", icon: CompassIcon },
  { href: "/explore", label: "Explore", icon: FilmStripIcon },
  { href: "/community", label: "Community", icon: ChatsCircleIcon },
];

/** Top-level routes that show the bottom navigation. Every other route gets a back bar instead. */
export const tabRoutes = new Set([
  "/", "/tools/advisor",
  ...navigationGroups.flatMap(group => group.items.map(item => item.href.split("?")[0])).filter(href => href.lastIndexOf("/") === 0),
]);

export function MobileNavigation({ path }: { path: string }) {
  const t = useTranslator();
  const router = useRouter();
  const routeIndex = destinations.findIndex(({ href }) => path === href);
  const activeIndex = routeIndex < 0 ? destinations.length : routeIndex;
  const [selectedIndex, selectTab] = useOptimistic(activeIndex);

  return (
    <nav className="mobile-tab-bar glass-surface" aria-label={t("Bottom navigation")}
      style={{ "--tab-count": destinations.length + 1, "--active-tab": Math.max(selectedIndex, 0) } as CSSProperties}>
      <span className="mobile-tab-indicator" data-visible={selectedIndex >= 0} aria-hidden />
      {destinations.map(({ href, label, icon: Icon }, index) => (
        <Link key={href} href={href} className="mobile-tab" data-explore={href === "/explore" || undefined}
          data-selected={selectedIndex === index ? "" : undefined}
          onNavigate={(event) => {
            if (path === href && window.location.search === "") return;
            event.preventDefault();
            startTransition(() => {
              selectTab(index);
              router.push(href);
            });
          }}
          aria-current={activeIndex === index ? (path === href ? "page" : "location") : undefined}>
          <Icon aria-hidden size={23} weight={selectedIndex === index ? "fill" : "regular"} />
          <span>{href === "/community" ? t("Discuss") : t(label)}</span>
        </Link>
      ))}
      <NavigationMore path={path} className="mobile-tab" selected={selectedIndex === destinations.length} />
    </nav>
  );
}
