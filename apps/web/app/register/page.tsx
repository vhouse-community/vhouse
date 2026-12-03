import type { Metadata } from "next";
import Image from "next/image";
import { AuthForm } from "../../components/feature/forms";
import styles from "../login/login.module.css";

export const metadata: Metadata = { title: "Sign up", robots: { index: false } };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  return (
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="register-title">
        <div className={styles.content}>
          <h1 id="register-title" className={styles.heading}>Sign up</h1>
          <AuthForm register embedded next={typeof next === "string" ? next : ""} />
        </div>
      </section>
      <div className={styles.artwork}>
        <Image
          src="/auth/signup-studio.webp"
          alt="Illustration of makers collaborating in a workshop"
          fill
          loading="eager"
          sizes="(max-width: 536px) calc(100vw - 46px), (max-width: 720px) 490px, (max-width: 1168px) 53vw, 598px"
          className={styles.image}
        />
      </div>
    </div>
  );
}
