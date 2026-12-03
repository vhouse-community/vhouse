"use client";

import { useTranslator } from "../ui/locale-provider";
import Image from "next/image";
import type { Project } from "../../lib/types";
import { ProjectArt } from "./project-art";
import styles from "./project-art.module.css";

const mockScreens: Record<string, string> = {
  atlas: "Atlas map and location list",
  daftar: "Daftar income and expenses dashboard",
  ritm: "Ritm habit tracking and weekly progress screens",
  safar: "Safar travel planner and saved places map",
  madar: "Madar space game with a ship, planet, and asteroids",
  barf: "Ice-tile puzzle in Snowline",
  tunnel: "Platforms, lights, and batteries in Tunnel Runner",
};

export function ProjectPreview({ project, cover, describe = false }: {
  project: Pick<Project, "slug" | "art" | "category" | "images">;
  cover?: boolean;
  describe?: boolean;
}) {
  const t = useTranslator();
  const screenshot = project.images?.[0];
  if (screenshot) return <Image className={styles.screenshot} data-cover={cover || undefined} width={720} height={420}
    unoptimized src={screenshot.url} alt={describe ? t("Product cover") : ""} />;

  const alt = Object.hasOwn(mockScreens, project.slug) ? mockScreens[project.slug] : undefined;
  if (!alt) return <ProjectArt art={project.art} category={project.category} cover={cover} />;

  return <Image className={styles.screenshot} data-cover={cover || undefined} width={720} height={420}
    unoptimized src={`/previews/${project.slug}.webp`} alt={describe ? t(alt) : ""} />;
}
