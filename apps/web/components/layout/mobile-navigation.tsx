"use client";

import { useTranslator } from "../ui/locale-provider";
import { Compass, House, MessagesSquare, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useOptimistic, type CSSProperties } from "react";

const destinations = [
  { href: "/", label: "Home", icon: House },
  { href: "/projects", label: "Products", icon: Compass },
  { href: "/community", label: "Community", icon: MessagesSquare },
  { href: "/makers", label: "Builders", icon: Users },
  { href: "/profile", label: "Profile", icon: UserRound },
];
const profileSections = ["/dashboard", "/login", "/register", "/resources", "/help", "/submit"];

function isWithin(path: string, href: string) {
  return path === href || (href !== "/" && path.startsWith(`${href}/`));
}

export function MobileNavigation({ path }: { path: string }) {
  const t = useTranslator();
  const router = useRouter();
  const activeIndex = destinations.findIndex(({ href }) => isWithin(path, href)
    || (href === "/community" && isWithin(path, "/setups"))
    || (href === "/profile" && profileSections.some((section) => isWithin(path, section))));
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
          <Icon aria-hidden size={21} />
          <span>{href === "/community" ? t("Discuss") : t(label)}</span>
        </Link>
      ))}
    </nav>
  );
}
