"use client";

import { X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, type ComponentProps } from "react";
import { useTranslator } from "../ui/locale-provider";
import styles from "./menu-drawer.module.css";
import { NavigationPanel } from "./sidebar";
import panel from "./sidebar.module.css";

/** The desktop sidebar's menu as a slide-in drawer for phones and tablets. */
export function MenuDrawer({ onClose, ...navigation }: Omit<ComponentProps<typeof NavigationPanel>, "action"> & { onClose: () => void }) {
  const t = useTranslator();
  const address = `${navigation.path}?${useSearchParams()}`;
  const openedAt = useRef(address);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
    closeButton.current?.focus();
    const phone = window.matchMedia("(max-width: 850px)");
    phone.addEventListener("change", onClose);
    return () => {
      window.clearTimeout(closeTimer.current);
      phone.removeEventListener("change", onClose);
    };
  }, [onClose]);
  // The chosen row stays lit until its page is ready, then the drawer steps aside.
  useEffect(() => { if (address !== openedAt.current) dialog.current?.close(); }, [address]);

  return (
    <dialog ref={dialog} className={styles.drawer} aria-label={t("Main menu")}
      // Leave the drawer mounted while it slides out.
      onClose={event => { if (event.target === event.currentTarget) closeTimer.current = window.setTimeout(onClose, 220); }}
      onClick={event => {
        const link = (event.target as Element).closest("a");
        if (event.target === event.currentTarget || link?.href === window.location.href) dialog.current?.close();
      }}>
      <NavigationPanel {...navigation} onSearch={() => { dialog.current?.close(); navigation.onSearch(); }} action={
        <button ref={closeButton} type="button" className={panel.toggle} aria-label={t("Close menu")} onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
      } />
    </dialog>
  );
}
