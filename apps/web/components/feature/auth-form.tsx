"use client";

import { track } from "../../lib/product-events";
import { clearLocalNoticeVisuals } from "../../lib/device-notifications";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { PlugsConnectedIcon } from "@phosphor-icons/react";
import { ArrowLeft, Eye, EyeOff, LogIn, Mail, MailCheck, UserRoundPlus } from "lucide-react";
import Link from "../ui/locale-link";
import { useLocale, useTranslator } from "../ui/locale-provider";
import { isMcpInteractionDestination, mcpAuthTranslator } from "../../lib/mcp-auth";
import { localePath } from "../../lib/locale-path";
import { useRouter } from "../../lib/locale-navigation";
import { api, ApiError } from "../../lib/api";
import { Status, useResource } from "./shared";
import styles from "./feature.module.css";
import authStyles from "./auth-form.module.css";

function safeDestination(value: string) {
  // Forward only to destinations within this app.
  return /^\/(?![\/\\])/.test(value) && !value.includes("\\") && !/[\u0000-\u001f\u007f]/.test(value)
    ? value
    : "/profile";
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

type AuthMethod = "email" | "google" | "github";
type Draft = { name: string; handle: string; email: string; password: string };
type AuthStage =
  | { step: "methods" }
  | { step: "emailChoice" }
  | { step: "signIn" }
  | { step: "signUp" }
  | { step: "verify" };

const lastAuthMethodKey = "vhouse:last-auth-method";

function rememberAuthMethod(method: AuthMethod) {
  try {
    localStorage.setItem(lastAuthMethodKey, method);
  } catch {
    // Storage may be unavailable; the hint is optional.
  }
}

const oauthErrors: Record<string, string> = {
  provider_unavailable: "Social sign-in is not configured yet.",
  provider_cancelled: "Sign-in was cancelled.",
  email_conflict: "This email belongs to an existing account. Sign in with your current method.",
  oauth_failed: "Could not sign in with that provider. Try again.",
};

export function AuthForm({ next, oauthError }: { next: string; oauthError?: string }) {
  const baseTranslator = useTranslator();
  const mcp = isMcpInteractionDestination(next);
  const locale = useLocale();
  const t = mcp ? mcpAuthTranslator(locale) : baseTranslator;
  const router = useRouter();
  const [stage, setStage] = useState<AuthStage>({ step: "methods" });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [draft, setDraft] = useState<Draft>({ name: "", handle: "", email: "", password: "" });
  const [verificationEmail, setVerificationEmail] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [lastMethod, setLastMethod] = useState<AuthMethod>();
  const [providerAttempt, setProviderAttempt] = useState(0);
  const providers = useResource<{ google: boolean; github: boolean }>("/auth/providers", providerAttempt);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((remaining) => Math.max(0, remaining - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(lastAuthMethodKey);
      if (stored === "email" || stored === "google" || stored === "github") setLastMethod(stored);
    } catch {
      // Storage may be unavailable; the hint is optional.
    }
  }, []);

  // Offer a username from the Latin name, or from the email, until the maker types their own.
  const ownHandle = useRef(false);
  function suggestHandle(event: FormEvent<HTMLInputElement>) {
    const fields = event.currentTarget.form?.elements;
    const input = (name: string) => fields?.namedItem(name) as HTMLInputElement;
    if (!fields || ownHandle.current) return;
    const clean = (text: string) => text.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
    const name = clean(input("name").value), email = clean(input("email").value.split("@")[0]);
    input("handle").value = name.length >= 3 ? name : email.length >= 3 ? email : "";
  }

  function go(nextStage: AuthStage) {
    setStage(nextStage);
    setFailure("");
    setShowPassword(false);
    if (nextStage.step !== "verify") setResendSeconds(0);
  }

  function finishSignIn(method: AuthMethod) {
    track(stage.step === "verify" ? "sign_up" : "login", { method });
    rememberAuthMethod(method);
    void clearLocalNoticeVisuals();
    window.dispatchEvent(new CustomEvent("vhouse:session"));
    const destination = safeDestination(next);
    if (isMcpInteractionDestination(destination)) {
      window.location.replace(destination);
      return;
    }
    router.replace(destination);
    router.refresh();
  }

  async function resendCode() {
    if (resendSeconds > 0 || pending) return;
    setPending(true);
    setFailure("");
    try {
      await api("/auth/register/resend", {
        method: "POST",
        body: JSON.stringify({ email: verificationEmail }),
      });
      setResendSeconds(60);
    } catch (error) {
      setFailure(errorMessage(error, t("Could not send the verification code. Try again.")));
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const code = typeof values.code === "string" ? values.code : "";
    if (stage.step === "verify" && !code) return;
    setPending(true);
    setFailure("");
    try {
      if (stage.step === "signUp") {
        const saved: Draft = {
          name: String(values.name ?? ""),
          handle: String(values.handle ?? ""),
          email: String(values.email ?? ""),
          password: String(values.password ?? ""),
        };
        await api("/auth/register", { method: "POST", body: JSON.stringify(saved) });
        setDraft(saved);
        ownHandle.current = true;
        setVerificationEmail(saved.email);
        setStage({ step: "verify" });
        setResendSeconds(60);
      } else if (stage.step === "verify") {
        await api("/auth/register/verify", {
          method: "POST",
          body: JSON.stringify({ email: verificationEmail, code }),
        });
        finishSignIn("email");
      } else if (stage.step === "signIn") {
        await api("/auth/login", {
          method: "POST",
          body: JSON.stringify(values),
        });
        finishSignIn("email");
      }
    } catch (error) {
      const fallback = stage.step === "signUp"
        ? t("Could not create your account. Check your details and try again.")
        : stage.step === "verify"
          ? t("The verification code is incorrect or has expired.")
          : t("Could not sign in. Check your email and password.");
      setFailure(errorMessage(error, fallback));
    } finally {
      setPending(false);
    }
  }

  function startOAuth(provider: "google" | "github") {
    rememberAuthMethod(provider);
    const query = new URLSearchParams({ next: localePath(safeDestination(next), locale) });
    if (mcp) query.set("mcpLang", locale);
    window.location.assign(`/api/auth/oauth/${provider}?${query.toString()}`);
  }

  const oauthFailure = oauthError
    ? t(oauthErrors[oauthError] ?? "Could not sign in with that provider. Try again.")
    : "";

  const lastUsed = (method: AuthMethod) => lastMethod === method
    ? <span className={authStyles.lastUsed}>{t("Last used")}</span>
    : null;

  if (stage.step === "methods") {
    return (
      <div className={authStyles.methods}>
        <div className={authStyles.methodButtons}>
          {!mcp && <Link className={`${authStyles.methodButton} ${authStyles.aiButton}`} href="/mcp">
            <PlugsConnectedIcon size={20} aria-hidden />
            <span>{t("Continue with AI")}</span>
            <span className={authStyles.methodTag}>MCP</span>
          </Link>}
          <button className={authStyles.methodButton} type="button" onClick={() => go({ step: "emailChoice" })}>
            <Mail size={19} aria-hidden />
            <span>{t("Continue with email")}</span>
            {lastUsed("email")}
          </button>
          <button
            className={authStyles.methodButton}
            type="button"
            disabled={pending || !providers.data?.github}
            onClick={() => startOAuth("github")}
            title={providers.data && !providers.data.github ? t("GitHub sign-in is not configured.") : undefined}
          >
            <GitHubMark />
            <span>{t("Continue with GitHub")}</span>
            {lastUsed("github")}
          </button>
          <button
            className={authStyles.methodButton}
            type="button"
            disabled={pending || !providers.data?.google}
            onClick={() => startOAuth("google")}
            title={providers.data && !providers.data.google ? t("Google sign-in is not configured.") : undefined}
          >
            <GoogleMark />
            <span>{t("Continue with Google")}</span>
            {lastUsed("google")}
          </button>
        </div>
        {mcp && <p className={authStyles.stepCopy}>{t("Sign in securely here, not in your AI chat.")}</p>}
        {mcp && !providers.data && !providers.error && <p role="status">{t("Checking available sign-in methods…")}</p>}
        {mcp && Boolean(providers.error) && <Status error>{t("Could not check social sign-in. You can continue with email or try again.")} <button className={authStyles.textButton} type="button" onClick={() => setProviderAttempt(v => v + 1)}>{t("Try again")}</button></Status>}
        {oauthFailure && <Status error>{oauthFailure}</Status>}
      </div>
    );
  }

  if (stage.step === "emailChoice") {
    return (
      <div className={authStyles.step}>
        <button className={authStyles.backButton} type="button" onClick={() => go({ step: "methods" })}>
          <ArrowLeft size={16} aria-hidden />{t("Back")}
        </button>
        <div className={authStyles.stepIntro}>
          <span className={authStyles.stepIcon} aria-hidden><Mail size={20} /></span>
          <div>
            <h2 className={authStyles.stepTitle}>{t("Continue with email")}</h2>
            <p className={authStyles.stepCopy}>{t("Do you want to sign in or create a new account?")}</p>
          </div>
        </div>
        <div className={authStyles.choiceButtons}>
          <button className={authStyles.methodButton} type="button" onClick={() => go({ step: "signIn" })}>
            <LogIn size={19} aria-hidden /><span>{t("Sign in")}</span>
          </button>
          <button className={authStyles.methodButton} type="button" onClick={() => go({ step: "signUp" })}>
            <UserRoundPlus size={19} aria-hidden /><span>{t("Sign up")}</span>
          </button>
        </div>
      </div>
    );
  }

  if (stage.step === "verify") {
    return (
      <form className={styles.form} method="post" onSubmit={submit}>
        <div className={authStyles.stepIntro}>
          <span className={authStyles.stepIcon} aria-hidden><MailCheck size={21} /></span>
          <div>
            <h2 className={authStyles.stepTitle}>{t("Check your email")}</h2>
            <p className={authStyles.stepCopy}>{t("Enter the 6-digit code sent to {email}.", { email: verificationEmail })}</p>
          </div>
        </div>
        <label>{t("Verification code")}
          <input
            className={authStyles.codeInput}
            name="code"
            type="text"
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            minLength={6}
            maxLength={6}
            required
            autoFocus
            aria-describedby="code-hint"
            onInput={(event) => {
              const input = event.currentTarget;
              const digits = input.value.replace(/\D/g, "").slice(0, 6);
              if (input.value !== digits) input.value = digits;
              if (digits.length === 6 && !pending) input.form?.requestSubmit();
            }}
          />
          <small id="code-hint" className={authStyles.codeHint}>{t("The code expires in 10 minutes. Check your spam folder if it does not arrive.")}</small>
        </label>
        {failure && <Status error>{failure}</Status>}
        <div className={authStyles.verifyActions}>
          <button className={authStyles.textButton} type="button" onClick={() => go({ step: "signUp" })}>{t("Change email")}</button>
          <button className={authStyles.textButton} type="button" onClick={resendCode} disabled={pending || resendSeconds > 0}>
            {resendSeconds > 0 ? t("Resend code in {seconds}s", { seconds: resendSeconds }) : t("Resend code")}
          </button>
        </div>
        <button className="button primary" type="submit" disabled={pending}>
          {pending ? t("Please wait…") : t("Verify email")}
        </button>
      </form>
    );
  }

  const signingUp = stage.step === "signUp";
  return (
    <form key={stage.step} className={styles.form} method="post" onSubmit={submit}>
      <button className={authStyles.backButton} type="button" onClick={() => go({ step: "emailChoice" })}>
        <ArrowLeft size={16} aria-hidden />{t("Back")}
      </button>
      <div className={authStyles.stepIntro}>
        <span className={authStyles.stepIcon} aria-hidden>{signingUp ? <UserRoundPlus size={20} /> : <LogIn size={20} />}</span>
        <div>
          <h2 className={authStyles.stepTitle}>{t(signingUp ? "Create your account" : "Sign in with email")}</h2>
          <p className={authStyles.stepCopy}>
            {t(signingUp ? "Use your email and a password to get started." : "Welcome back. Enter your account details.")}
          </p>
        </div>
      </div>
      {signingUp && (
        <>
          <label>{t("Name")}
            <input name="name" autoComplete="name" dir="auto" minLength={2} maxLength={80} required defaultValue={draft.name} onInput={suggestHandle} />
          </label>
          <label>{t("Username")}
            <input name="handle" autoComplete="username" dir="ltr" autoCapitalize="none" spellCheck={false} pattern="[a-zA-Z0-9_\-]{3,32}" minLength={3} maxLength={32} required aria-describedby="handle-hint" defaultValue={draft.handle} onInput={(event) => { ownHandle.current = Boolean(event.currentTarget.value); }} />
            <small id="handle-hint">{t("3–32 letters, numbers, hyphens, or underscores")}</small>
          </label>
        </>
      )}
      <label>{t("Email")}
        <input name="email" type="email" dir="ltr" autoComplete={signingUp ? "email" : "username"} autoCapitalize="none" spellCheck={false} required defaultValue={draft.email} onInput={signingUp ? suggestHandle : undefined} />
      </label>
      <div className={authStyles.field}>
        <label htmlFor="auth-password">{t("Password")}</label>
        <span className={authStyles.passwordField}>
          <input
            id="auth-password"
            name="password"
            type={showPassword ? "text" : "password"}
            dir="ltr"
            autoComplete={signingUp ? "new-password" : "current-password"}
            minLength={signingUp ? 8 : undefined}
            maxLength={128}
            required
            defaultValue={draft.password}
          />
          <button
            className={authStyles.passwordToggle}
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? t("Hide password") : t("Show password")}
            aria-pressed={showPassword}
          >
            {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
          </button>
        </span>
        {signingUp && <small>{t("At least 8 characters")}</small>}
      </div>
      {failure && <Status error>{failure}</Status>}
      <button className="button primary" type="submit" disabled={pending}>
        {pending ? t("Please wait…") : t(signingUp ? "Sign up" : "Sign in")}
      </button>
    </form>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.86c2.26-2.09 3.56-5.17 3.56-8.87Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  );
}

function GitHubMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}
