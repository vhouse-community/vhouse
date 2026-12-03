import Image from "next/image";
import type { Project } from "../../lib/types";
import { ProjectArt } from "./project-art";
import styles from "./project-art.module.css";

const mockScreens: Record<string, string> = {
  atlas: "نقشه و فهرست مکان‌های اطلس",
  daftar: "داشبورد درآمد و هزینه‌های دفتر",
  ritm: "صفحه‌های ثبت عادت و پیشرفت هفتگی ریتم",
  safar: "برنامهٔ سفر و نقشهٔ مکان‌های ذخیره‌شده در سفرک",
  madar: "صحنهٔ بازی مدارگرد با سفینه، سیاره و خرده‌سنگ‌ها",
  barf: "معمای کاشی‌های یخی در بازی خط برف",
  tunnel: "سکوها، چراغ و باتری‌های بازی تونل‌گرد",
};

export function ProjectPreview({ project, cover, describe = false }: {
  project: Pick<Project, "slug" | "art" | "category" | "images">;
  cover?: boolean;
  describe?: boolean;
}) {
  const screenshot = project.images?.[0];
  if (screenshot) return <Image className={styles.screenshot} data-cover={cover || undefined} width={720} height={420}
    unoptimized src={screenshot.url} alt={describe ? "کاور محصول" : ""} />;

  const alt = Object.hasOwn(mockScreens, project.slug) ? mockScreens[project.slug] : undefined;
  if (!alt) return <ProjectArt art={project.art} category={project.category} cover={cover} />;

  return <Image className={styles.screenshot} data-cover={cover || undefined} width={720} height={420}
    unoptimized src={`/previews/${project.slug}.webp`} alt={describe ? alt : ""} />;
}
