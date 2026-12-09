import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import Image from "next/image";
import { AuthForm } from "../../components/feature/forms";
import styles from "../login/login.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Sign up"), robots: { index: false } };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string | string[]; oauthError?: string | string[] }> }) {
  const t = await getTranslator();
  const { next, oauthError } = await searchParams;
  return (
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="register-title">
        <div className={styles.content}>
          <h1 id="register-title" className={styles.heading}>{t("Sign up")}</h1>
          <p className={styles.lead}>{t("Create an account to launch projects and join the community.")}</p>
          <AuthForm register embedded next={typeof next === "string" ? next : ""} oauthError={typeof oauthError === "string" ? oauthError : undefined} />
        </div>
      </section>
      <div className={styles.artwork}>
        <Image
          src="/auth/signup-studio-v2.webp"
          alt={t("Illustration of builders collaborating in a workshop")}
          fill
          loading="eager"
          sizes="(max-width: 536px) calc(100vw - 46px), (max-width: 720px) 490px, (max-width: 1168px) 53vw, 598px"
          className={styles.image}
        />
      </div>
    </div>
  );
}
