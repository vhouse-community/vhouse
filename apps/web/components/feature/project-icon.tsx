"use client";

import Image from "next/image";
import { useState } from "react";
import { projectIcon, type Project } from "../../lib/types";
import styles from "./project-icon.module.css";

const tones = ["violet", "cyan", "lime", "orange", "pink"] as const;

function tone(slug: string) {
  let hash = 0;
  for (const character of slug) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return tones[hash % tones.length];
}

/** The project's app icon, or a monogram tile when the maker has not uploaded one. */
export function ProjectIcon({ project, size = "md" }: { project: Pick<Project, "slug" | "name" | "images">; size?: "sm" | "md" | "lg" }) {
  const icon = projectIcon(project);
  const [failed, setFailed] = useState<string>();
  const usable = icon && icon.url !== failed;
  return (
    <span className={styles.icon} data-size={size} data-tone={usable ? undefined : tone(project.slug)} aria-hidden="true">
      {usable
        ? <Image src={icon.url} alt="" width={160} height={160} unoptimized draggable={false} onError={() => setFailed(icon.url)} />
        : <bdi>{Array.from(project.name.trim())[0]?.toUpperCase()}</bdi>}
    </span>
  );
}
