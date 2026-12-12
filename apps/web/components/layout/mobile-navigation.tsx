"use client";

import { useTranslator } from "../ui/locale-provider";
import { ChatsCircleIcon, CompassIcon, HouseIcon, UserCircleIcon, UsersThreeIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useOptimistic, type CSSProperties } from "react";

const destinations = [
  { href: "/", label: "Home", icon: HouseIcon },
  { href: "/projects", label: "Products", icon: CompassIcon },
  { href: "/community", label: "Community", icon: ChatsCircleIcon },
  { href: "/builders", label: "Builders", icon: UsersThreeIcon },
  { href: "/profile", label: "Profile", icon: UserCircleIcon },
];

/** Top-level routes that show the bottom navigation. Every other route gets a back bar instead. */
export const tabRoutes = new Set(["/", "/projects", "/community", "/builders", "/profile", "/setups"]);

export function MobileNavigation({ path }: { path: string }) {
  const t = useTranslator();
  const router = useRouter();
  const activeIndex = destinations.findIndex(({ href }) => path === href || (href === "/community" && path === "/setups"));
  const [selectedIndex, selectTab] = useOptimistic(activeIndex);

  return (
    <nav className="mobile-tab-bar glass-surface" aria-label={t("Bottom navigation")}
      style={{ "--active-tab": Math.max(selectedIndex, 0) } as CSSProperties}>
      <span className="mobile-tab-indicator" data-visible={selectedIndex >= 0} aria-hidden />
      {destinations.map(({ href, label, icon: Icon }, index) => (
        <Link key={href} href={href} className="mobile-tab"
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
    </nav>
  );
}
