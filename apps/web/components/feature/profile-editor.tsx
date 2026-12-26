"use client";

import { useTranslator } from "../ui/locale-provider";
import Link from "../ui/locale-link";
import Image from "next/image";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ApiError, api } from "../../lib/api";
import { avatarAccept, avatarFormatsHint, avatarProcessingHint, AvatarPreparationError, prepareAvatar } from "../../lib/prepare-avatar";
import { availabilityLabels, type AiTool, type Availability, type Maker } from "../../lib/types";
import { Back, Page, Status, useResource } from "./shared";
import { AiStackPicker } from "./ai-stack";
import { FilterSelect } from "../ui/select";
import { platforms } from "./profile-social";
import links from "./profile-links.module.css";
import styles from "./feature.module.css";

const loginHref = "/login?next=%2Fprofile%2Fedit";

function ProfileForm({ maker }: { maker: Maker }) {
  const t = useTranslator();
  const [name, setName] = useState(maker.name);
  const [handle, setHandle] = useState(maker.handle);
  const [bio, setBio] = useState(maker.bio);
  const [skills, setSkills] = useState(maker.skills ?? "");
  const [lookingFor, setLookingFor] = useState(maker.lookingFor ?? "");
  const [availability, setAvailability] = useState<Availability>(maker.availability ?? "not_looking");
  const [socialLinks, setSocialLinks] = useState(maker.socialLinks ?? {});
  const [contactUrl, setContactUrl] = useState(maker.contactUrl ?? "");
  const [aiStack, setAiStack] = useState<AiTool[]>(maker.aiStack ?? []);
  const [avatarMime, setAvatarMime] = useState<string | null>(maker.avatarMimeType ?? null);
  const [avatarOwner, setAvatarOwner] = useState(maker.handle);
  const [avatarVersion, setAvatarVersion] = useState(0);
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const [avatarDraft, setAvatarDraft] = useState<{ data: string; url: string } | null>(null);
  const [avatarRemoved, setAvatarRemoved] = useState(false);
  const [avatarPending, setAvatarPending] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState("");
  const avatarInput = useRef<HTMLInputElement>(null);
  const preparingAvatar = useRef(false);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);

  const avatarPreview = avatarDraft?.url
    ?? (!avatarRemoved && avatarMime ? `/api/makers/${encodeURIComponent(avatarOwner)}/avatar${avatarVersion ? `?v=${avatarVersion}` : ""}` : undefined);

  async function chooseAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || preparingAvatar.current || pending) return;
    preparingAvatar.current = true;
    setAvatarNotice("");
    setAvatarPending(true);
    setSaved(false);
    try {
      setAvatarDraft(await prepareAvatar(file));
      setFailedAvatar(undefined);
      setAvatarRemoved(false);
    } catch (error) {
      setAvatarNotice(error instanceof AvatarPreparationError ? t(error.message) : t("Could not open this image."));
    } finally {
      preparingAvatar.current = false;
      setAvatarPending(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || avatarPending || preparingAvatar.current) return;
    setPending(true);
    setSaved(false);
    setFailure("");
    setSessionExpired(false);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const profile = await api<Maker>("/auth/me", {
        signal: controller.signal,
        method: "PATCH",
        body: JSON.stringify({
          expectedHandle: avatarOwner,
          name, handle, bio, skills, lookingFor, availability, contactUrl, aiStack,
          socialLinks: Object.fromEntries(Object.entries(socialLinks).filter(([, url]) => url?.trim())),
          avatar: avatarRemoved ? null : avatarDraft ? { data: avatarDraft.data } : undefined,
        }),
      });
      setName(profile.name);
      setHandle(profile.handle);
      setBio(profile.bio);
      setSkills(profile.skills ?? "");
      setLookingFor(profile.lookingFor ?? "");
      setAvailability(profile.availability ?? "not_looking");
      setSocialLinks(profile.socialLinks ?? {});
      setContactUrl(profile.contactUrl ?? "");
      setAiStack(profile.aiStack ?? []);
      setAvatarMime(profile.avatarMimeType ?? null);
      setAvatarOwner(profile.handle);
      if (avatarRemoved || avatarDraft || profile.handle !== avatarOwner) {
        setAvatarVersion(Date.now());
        setFailedAvatar(undefined);
      }
      setAvatarDraft(null);
      setAvatarRemoved(false);
      window.dispatchEvent(new CustomEvent("vhouse:session"));
      setSaved(true);
    } catch (error) {
      if (controller.signal.aborted) {
        setFailure(t("Saving took too long. Your changes are still here; try again."));
      } else if (error instanceof ApiError && error.status === 401) {
        setSessionExpired(true);
        setFailure(t("Sign in again to save changes."));
      } else if (error instanceof ApiError && error.status === 413) {
        setFailure(t("The profile changes are too large. Choose a smaller photo and try again."));
      } else if (error instanceof ApiError && (error.status === 400 || error.status === 409)) {
        setFailure(error.message);
      } else {
        setFailure(t("Changes could not be saved. Try again."));
      }
    } finally {
      clearTimeout(timer);
      setPending(false);
    }
  }

  return (
    <form className={styles.form} method="post" onSubmit={save} onChange={() => setSaved(false)}>
      <div className={styles.avatarField}>
        <span className={styles.avatarPreview} aria-hidden="true">
          {avatarPreview && failedAvatar !== avatarPreview
            ? <Image src={avatarPreview} alt="" width={96} height={96} unoptimized onError={() => setFailedAvatar(avatarPreview)} />
            : Array.from(name.trim())[0]}
        </span>
        <div className={styles.avatarFieldBody}>
          <strong>{t("Profile photo")}</strong>
          <div className={styles.avatarFieldActions}>
            <input ref={avatarInput} type="file" accept={avatarAccept} hidden
              onChange={chooseAvatar} disabled={pending || avatarPending} />
            <button type="button" className="button" onClick={() => avatarInput.current?.click()} disabled={pending || avatarPending}>
              {avatarPending ? t("Preparing photo…") : t("Change photo")}
            </button>
            {avatarPreview && (
              <button type="button" className="button" disabled={pending || avatarPending}
                onClick={() => { setAvatarDraft(null); setAvatarRemoved(true); setSaved(false); }}>{t("Remove photo")}</button>
            )}
          </div>
          <small>{t(avatarFormatsHint)}</small>
          <small>{t(avatarProcessingHint)}</small>
          <small>{t("Your profile photo is public. If you sign in with Google or GitHub, we may use your account photo when you do not have one. You can replace or remove it.")}</small>
          {avatarNotice && <Status error>{avatarNotice}</Status>}
        </div>
      </div>
      <label>{t("Display name")}
        <input name="name" autoComplete="name" dir="auto" minLength={2} maxLength={80} required
          readOnly={pending} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label>{t("Username")}
        <input name="handle" autoComplete="username" dir="ltr" pattern="[a-zA-Z0-9_\-]{3,32}" minLength={3} maxLength={32} required
          readOnly={pending} value={handle} onChange={(event) => setHandle(event.target.value)} aria-describedby="profile-handle-hint" />
      </label>
      <small id="profile-handle-hint">{t("3–32 letters, numbers, hyphens, or underscores")}</small>
      <label>{t("Short description")}
        <textarea name="bio" dir="auto" maxLength={500} aria-describedby="profile-bio-hint"
          readOnly={pending} value={bio} onChange={(event) => setBio(event.target.value)} />
      </label>
      <small id="profile-bio-hint">{t("Optional, up to 500 characters")}</small>
      <fieldset className={styles.editorSection}>
        <legend>{t("Meet collaborators")}</legend>
        <label>{t("Skills and interests")}
          <input name="skills" dir="auto" maxLength={200} placeholder={t("React, product design, AI")} value={skills} onChange={(event) => setSkills(event.target.value)} readOnly={pending} />
        </label>
        <label>{t("Collaboration status")}
          <FilterSelect variant="field" label={t("Collaboration status")} name="availability" value={availability}
            onChange={(value) => setAvailability(value as Availability)} disabled={pending}
            options={Object.entries(availabilityLabels).map(([key, text]) => [key, t(text)] as const)} />
        </label>
        <label>{t("What would you like help with?")}
          <textarea name="lookingFor" dir="auto" maxLength={500} placeholder={t("A designer to test the first version, or someone to build with…")} value={lookingFor} onChange={(event) => setLookingFor(event.target.value)} readOnly={pending} />
        </label>
        <label>{t("Public contact link")} <small>{t("Optional")}</small>
          <input name="contactUrl" type="url" dir="ltr" maxLength={2048} placeholder="https://…" value={contactUrl} onChange={(event) => setContactUrl(event.target.value)} readOnly={pending} aria-describedby="public-contact-hint" />
        </label>
        <small id="public-contact-hint">{t("Anyone can see this link. Use a social profile or contact page you want to share. Leave it empty to keep it private.")}</small>
      </fieldset>
      <fieldset className={styles.editorSection}>
        <legend>{t("Public social links")}</legend>
        <small>{t("Only the profiles you enter here will be shown. Clear a field to remove its link.")}</small>
        <div className={links.fields}>
          {platforms.map(({ key, name, example, Icon }) => (
            <label key={key}>
              <span><Icon size={16} aria-hidden /><bdi>{name}</bdi></span>
              <input name={key} type="url" dir="ltr" maxLength={2048} placeholder={example}
                value={socialLinks[key] ?? ""} readOnly={pending}
                onChange={(event) => setSocialLinks({ ...socialLinks, [key]: event.target.value })} />
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className={styles.editorSection}>
        <legend>{t("AI stack")}</legend>
        <div className={styles.stackField}>
          <span id="ai-stack-label">{t("Models and agents you build with")}</span>
          <AiStackPicker value={aiStack} onChange={setAiStack} describedBy="ai-stack-hint" disabled={pending} label={t("Models and agents you build with")} />
          <small id="ai-stack-hint">{t("Pick from the live catalog or add your own. This appears on your public profile.")}</small>
        </div>
      </fieldset>
      {failure && <Status error>{failure}</Status>}
      {saved && <Status>{t("Profile saved.")}</Status>}
      <div className={styles.actions}>
        <button className="button primary" type="submit" disabled={pending || avatarPending}>{pending ? t("Saving…") : t("Save changes")}</button>
        <Link className="button" href={`/builders/${encodeURIComponent(handle)}`}>{t("View public profile")}</Link>
        {sessionExpired && <Link className="button" href={loginHref}>{t("Sign in again")}</Link>}
      </div>
    </form>
  );
}

export function ProfileEditor() {
  const t = useTranslator();
  const { data: maker, error } = useResource<Maker | null>("/auth/me");
  return (
    <Page narrow title={t("Edit profile")} description={t("Help other builders understand your skills, what you are building, and how to connect.")}>
      <Back href="/profile">{t("Back to profile")}</Back>
      {error ? (
        <>
          <Status error>{t("Could not load this profile.")}</Status>
          <button className="button" type="button" onClick={() => window.location.reload()}>{t("Try again")}</button>
        </>
      ) : maker === undefined ? <Status>{t("Loading profile…")}</Status> : maker === null ? (
        <>
          <Status>{t("Sign in to edit your profile.")}</Status>
          <Link className="button primary" href={loginHref}>{t("Sign in")}</Link>
        </>
      ) : <ProfileForm maker={maker} />}
    </Page>
  );
}
