import { getLocale, getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import Image from "next/image";
import { AuthForm } from "../../components/feature/auth-form";
import { isMcpInteractionDestination, mcpAuthTranslator } from "../../lib/mcp-auth";
import styles from "./login.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Sign in or sign up"), robots: { index: false } };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[]; oauthError?: string | string[] }> }) {
  const baseTranslator = await getTranslator();
  const { next, oauthError } = await searchParams;
  const mcp = isMcpInteractionDestination(next);
  const language = await getLocale();
  const t = mcp ? mcpAuthTranslator(language) : baseTranslator;
  return (
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="login-title" lang={mcp ? language : undefined} dir={mcp ? (language === "fa" ? "rtl" : "ltr") : undefined}>
        <div className={styles.content}>
          <h1 id="login-title" className={styles.heading}>{t(mcp ? "Connect your AI to V-House" : "Sign in or sign up")}</h1>
          <p className={styles.lead}>{t(mcp ? "Choose a sign-in method. If you are new to V-House, GitHub or Google can create your account. Next, review access and return to your AI." : "Choose how you want to continue to vhouse.")}</p>
          <AuthForm next={typeof next === "string" ? next : ""} oauthError={typeof oauthError === "string" ? oauthError : undefined} />
        </div>
      </section>
      <div className={styles.artwork}>
        <Image
          src="/auth/login-studio.webp"
          alt={t("Illustration of a graphic design studio")}
          fill
          loading="eager"
          sizes="(max-width: 536px) calc(100vw - 46px), (max-width: 720px) 490px, (max-width: 1168px) 53vw, 598px"
          className={styles.image}
        />
      </div>
    </div>
  );
}
