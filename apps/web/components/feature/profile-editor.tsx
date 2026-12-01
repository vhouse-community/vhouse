"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ApiError, api } from "../../lib/api";
import type { Maker } from "../../lib/types";
import { Back, Page, Status, useResource } from "./shared";
import styles from "./feature.module.css";

const loginHref = "/login?next=%2Fdashboard%2Fprofile";

function ProfileForm({ maker }: { maker: Maker }) {
  const [name, setName] = useState(maker.name);
  const [bio, setBio] = useState(maker.bio);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setSaved(false);
    setFailure("");
    setSessionExpired(false);
    try {
      const profile = await api<Maker>("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ name, bio }),
      });
      setName(profile.name);
      setBio(profile.bio);
      setSaved(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSessionExpired(true);
        setFailure("برای ذخیرهٔ تغییرات دوباره وارد حساب شو.");
      } else if (error instanceof ApiError && error.status === 400) {
        setFailure(error.message);
      } else {
        setFailure("تغییرات ذخیره نشد. دوباره امتحان کن.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.form} method="post" onSubmit={save} onChange={() => setSaved(false)}>
      <label>نام نمایشی
        <input name="name" autoComplete="name" dir="auto" minLength={2} maxLength={80} required
          readOnly={pending} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label>معرفی کوتاه
        <textarea name="bio" dir="auto" maxLength={500} aria-describedby="profile-bio-hint"
          readOnly={pending} value={bio} onChange={(event) => setBio(event.target.value)} />
      </label>
      <small id="profile-bio-hint">اختیاری، حداکثر ۵۰۰ نویسه</small>
      {failure && <Status error>{failure}</Status>}
      {saved && <Status>تغییرات پروفایل ذخیره شد.</Status>}
      <div className={styles.actions}>
        <button className="button primary" type="submit" disabled={pending}>{pending ? "در حال ذخیره…" : "ذخیره تغییرات"}</button>
        <Link className="button" href={`/makers/${encodeURIComponent(maker.handle)}`}>دیدن پروفایل عمومی</Link>
        {sessionExpired && <Link className="button" href={loginHref}>ورود دوباره</Link>}
      </div>
    </form>
  );
}

export function ProfileEditor() {
  const { data: maker, error } = useResource<Maker | null>("/auth/me");
  return (
    <Page title="ویرایش پروفایل" description="نام و معرفی کوتاه در پروفایل عمومی‌ات نمایش داده می‌شن.">
      <Back href="/dashboard">بازگشت به پنل سازنده</Back>
      {error ? (
        <>
          <Status error>دریافت پروفایل ممکن نبود.</Status>
          <button className="button" type="button" onClick={() => window.location.reload()}>تلاش دوباره</button>
        </>
      ) : maker === undefined ? <Status>در حال بارگیری پروفایل…</Status> : maker === null ? (
        <>
          <Status>برای ویرایش پروفایل وارد حساب شو.</Status>
          <Link className="button primary" href={loginHref}>ورود</Link>
        </>
      ) : <ProfileForm maker={maker} />}
    </Page>
  );
}
