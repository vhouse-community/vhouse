import Link from "next/link";
import { Brand } from "./brand";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div><Brand /><p>A community for independent makers.</p></div>
        <nav aria-label="Footer links">
          <Link href="/projects">Explore products</Link>
          <Link href="/community">Community</Link>
          <Link href="/help">Help requests</Link>
          <Link href="/resources">Resources</Link>
        </nav>
      </div>
    </footer>
  );
}
