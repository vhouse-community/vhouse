"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ApiError, api } from "../../lib/api";
import { availabilityLabels, type Availability, type Maker } from "../../lib/types";
import { Back, Page, Status, useResource } from "./shared";
import { FilterSelect } from "../ui/select";
import styles from "./feature.module.css";

const loginHref = "/login?next=%2Fdashboard%2Fprofile";

function ProfileForm({ maker }: { maker: Maker }) {
  const [name, setName] = useState(maker.name);
  const [bio, setBio] = useState(maker.bio);
  const [skills, setSkills] = useState(maker.skills ?? "");
  const [lookingFor, setLookingFor] = useState(maker.lookingFor ?? "");
  const [availability, setAvailability] = useState<Availability>(maker.availability ?? "not_looking");
  const [contactUrl, setContactUrl] = useState(maker.contactUrl ?? "");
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
        body: JSON.stringify({ name, bio, skills, lookingFor, availability, contactUrl }),
      });
      setName(profile.name);
      setBio(profile.bio);
      setSkills(profile.skills ?? "");
      setLookingFor(profile.lookingFor ?? "");
      setAvailability(profile.availability ?? "not_looking");
      setContactUrl(profile.contactUrl ?? "");
      setSaved(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSessionExpired(true);
        setFailure("Sign in again to save changes.");
      } else if (error instanceof ApiError && error.status === 400) {
        setFailure(error.message);
      } else {
        setFailure("Changes could not be saved. Try again.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.form} method="post" onSubmit={save} onChange={() => setSaved(false)}>
      <label>Display name
        <input name="name" autoComplete="name" dir="auto" minLength={2} maxLength={80} required
          readOnly={pending} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <label>Short description
        <textarea name="bio" dir="auto" maxLength={500} aria-describedby="profile-bio-hint"
          readOnly={pending} value={bio} onChange={(event) => setBio(event.target.value)} />
      </label>
      <small id="profile-bio-hint">Optional, up to 500 characters</small>
      <fieldset className={styles.editorSection}>
        <legend>Meet collaborators</legend>
        <label>Skills and interests
          <input name="skills" dir="auto" maxLength={200} placeholder="React, product design, AI" value={skills} onChange={(event) => setSkills(event.target.value)} readOnly={pending} />
        </label>
        <label>Collaboration status
          <FilterSelect variant="field" label="Collaboration status" name="availability" value={availability}
            onChange={(value) => setAvailability(value as Availability)} disabled={pending}
            options={Object.entries(availabilityLabels)} />
        </label>
        <label>What would you like help with?
          <textarea name="lookingFor" dir="auto" maxLength={500} placeholder="A designer to test the first version, or someone to build with…" value={lookingFor} onChange={(event) => setLookingFor(event.target.value)} readOnly={pending} />
        </label>
        <label>Public contact link <small>Optional</small>
          <input name="contactUrl" type="url" dir="ltr" maxLength={2048} placeholder="https://…" value={contactUrl} onChange={(event) => setContactUrl(event.target.value)} readOnly={pending} aria-describedby="public-contact-hint" />
        </label>
        <small id="public-contact-hint">Anyone can see this link. Use a social profile or contact page you want to share. Leave it empty to keep it private.</small>
      </fieldset>
      {failure && <Status error>{failure}</Status>}
      {saved && <Status>Profile saved.</Status>}
      <div className={styles.actions}>
        <button className="button primary" type="submit" disabled={pending}>{pending ? "Saving…" : "Save changes"}</button>
        <Link className="button" href={`/makers/${encodeURIComponent(maker.handle)}`}>View public profile</Link>
        {sessionExpired && <Link className="button" href={loginHref}>Sign in again</Link>}
      </div>
    </form>
  );
}

export function ProfileEditor() {
  const { data: maker, error } = useResource<Maker | null>("/auth/me");
  return (
    <Page title="Edit profile" description="Help other makers understand your skills, what you are building, and how to connect.">
      <Back href="/dashboard">Back to dashboard</Back>
      {error ? (
        <>
          <Status error>Could not load this profile.</Status>
          <button className="button" type="button" onClick={() => window.location.reload()}>Try again</button>
        </>
      ) : maker === undefined ? <Status>Loading profile…</Status> : maker === null ? (
        <>
          <Status>Sign in to edit your profile.</Status>
          <Link className="button primary" href={loginHref}>Sign in</Link>
        </>
      ) : <ProfileForm maker={maker} />}
    </Page>
  );
}
