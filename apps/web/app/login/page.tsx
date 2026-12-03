import type { Metadata } from "next";
import Image from "next/image";
import { AuthForm } from "../../components/feature/forms";
import styles from "./login.module.css";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  return (
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="login-title">
        <div className={styles.content}>
          <h1 id="login-title" className={styles.heading}>Sign in</h1>
          <AuthForm embedded next={typeof next === "string" ? next : ""} />
        </div>
      </section>
      <div className={styles.artwork}>
        <Image
          src="/auth/login-studio.webp"
          alt="Illustration of a graphic design studio"
          fill
          loading="eager"
          sizes="(max-width: 536px) calc(100vw - 46px), (max-width: 720px) 490px, (max-width: 1168px) 53vw, 598px"
          className={styles.image}
        />
      </div>
    </div>
  );
}
