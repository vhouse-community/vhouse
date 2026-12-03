const demoFlag = process.env.NEXT_PUBLIC_VHOUSE_DEMO ?? process.env.NEXT_PUBLIC_SHIPIR_DEMO;
const demoEnabled = process.env.NODE_ENV === "development" || demoFlag === "1";

type DemoProject = {
  aspiration: string;
  photos: readonly [string, string];
  monthlyRevenueUSD: readonly [number, number, number, number, number, number];
  testers: number;
};

const projects: Record<string, DemoProject> = {
  hamnevesht: { aspiration: "Offline notes and unified search for Persian-speaking teams.", photos: ["workspace", "studio"], monthlyRevenueUSD: [200, 300, 300, 500, 700, 900], testers: 164 },
  kaargah: { aspiration: "Weekly planning and contract reminders for independent workers.", photos: ["studio", "workspace"], monthlyRevenueUSD: [0, 100, 200, 400, 600, 800], testers: 93 },
  pixelbaz: { aspiration: "A collaborative pixel-art editor with sprite sheet export for small game teams.", photos: ["arcade", "workspace"], monthlyRevenueUSD: [100, 200, 100, 400, 500, 700], testers: 130 },
  atlas: { aspiration: "Public neighborhood maps built from lists maintained by residents.", photos: ["landscape", "workspace"], monthlyRevenueUSD: [0, 0, 100, 200, 300, 500], testers: 63 },
  daftar: { aspiration: "Shareable monthly income and expense reports for freelancers.", photos: ["studio", "mobile"], monthlyRevenueUSD: [100, 300, 400, 400, 600, 1100], testers: 72 },
  ritm: { aspiration: "Shared habits, flexible reminders, and weekly progress reports.", photos: ["mobile", "workspace"], monthlyRevenueUSD: [0, 100, 100, 300, 500, 600], testers: 147 },
  safar: { aspiration: "Offline maps and shared lists for short group trips.", photos: ["landscape", "mobile"], monthlyRevenueUSD: [0, 0, 100, 200, 200, 400], testers: 51 },
  madar: { aspiration: "A playable demo with three orbits and a time-trial mode.", photos: ["space", "arcade"], monthlyRevenueUSD: [0, 100, 200, 300, 400, 800], testers: 210 },
  barf: { aspiration: "Twenty new ice puzzles and a level editor.", photos: ["winter", "arcade"], monthlyRevenueUSD: [0, 0, 100, 100, 300, 400], testers: 88 },
  tunnel: { aspiration: "A playable beta with branching paths and adjustable difficulty.", photos: ["arcade", "space"], monthlyRevenueUSD: [0, 0, 0, 100, 100, 200], testers: 33 },
  manzar: { aspiration: "A public guide to walking routes in each city.", photos: ["landscape", "mobile"], monthlyRevenueUSD: [0, 0, 0, 100, 200, 200], testers: 26 },
  avaz: { aspiration: "Persian transcription and subtitle exports for podcasters.", photos: ["studio", "workspace"], monthlyRevenueUSD: [100, 200, 300, 600, 800, 1200], testers: 81 },
};

export function getDemoProject(project: { slug: string; website: string }) {
  return demoEnabled && project.website === `https://example.com/#${project.slug}` && Object.hasOwn(projects, project.slug)
    ? projects[project.slug] : undefined;
}

const avatars: Record<string, string> = {
  "ali-rezaei": "ali",
  "sara-moradi": "sara",
  "nima-kadkhoda": "nima",
  "roya-mehr": "roya",
  "arman-sadeghi": "arman",
  "laleh-azadi": "laleh",
};

export function demoAvatar(handle: string) {
  return demoEnabled && Object.hasOwn(avatars, handle) ? `/demo/${avatars[handle]}.webp` : undefined;
}
