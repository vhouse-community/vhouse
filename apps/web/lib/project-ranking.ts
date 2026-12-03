import { isCurrentLaunchWeek } from "./launch-week";
import type { Project } from "./types";

const tiers = [
  { level: 1, name: "Newcomer", minimum: 0 },
  { level: 2, name: "Growing", minimum: 10 },
  { level: 3, name: "Established", minimum: 50 },
  { level: 4, name: "Standout", minimum: 90 },
  { level: 5, name: "Legendary", minimum: 125 },
] as const;

export const hotVoteMinimum = 5;
export const voteNumber = new Intl.NumberFormat("en-US").format;

export function getProjectLevel(votes: number) {
  const index = tiers.findLastIndex((tier) => votes >= tier.minimum);
  const tier = tiers[index];
  const next = tiers[index + 1];
  return {
    ...tier,
    next,
    progress: next ? (votes - tier.minimum) / (next.minimum - tier.minimum) : 1,
  };
}

export function compareProjectRank(a: Project, b: Project) {
  return b.votes - a.votes ||
    Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
    a.slug.localeCompare(b.slug, "en");
}

export function rankProjects(projects: Project[]) {
  return new Map(projects.filter(({ votes }) => votes > 0).sort(compareProjectRank)
    .map((project, index) => [project.slug, index + 1]));
}

export function hotProjects(projects: Project[], now = new Date()) {
  return projects.filter((project) => project.votes >= hotVoteMinimum && isCurrentLaunchWeek(project.createdAt, now))
    .sort(compareProjectRank)
    .slice(0, 3);
}

const tehranMonth = new Intl.DateTimeFormat("en-US-u-ca-persian", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "numeric",
});

export function monthlyLeader(projects: Project[], now = new Date()): Project | undefined {
  const thisMonth = tehranMonth.format(now);
  let leader: Project | undefined;
  for (const project of projects) {
    const launched = new Date(project.createdAt);
    if (!Number.isFinite(launched.getTime()) || launched > now || project.votes <= 0) continue;
    if (tehranMonth.format(launched) !== thisMonth) continue;
    if (!leader || compareProjectRank(project, leader) < 0) leader = project;
  }
  return leader;
}
