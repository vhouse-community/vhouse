import Link from "next/link";
import { Brand } from "./brand";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div><Brand /><p>برای آدم‌هایی که می‌سازن.</p></div>
        <nav aria-label="پیوندهای پایین صفحه">
          <Link href="/projects">کشف محصولات</Link>
          <Link href="/community">جامعه</Link>
          <Link href="/help">درخواست کمک</Link>
          <Link href="/resources">منابع</Link>
        </nav>
      </div>
    </footer>
  );
}
