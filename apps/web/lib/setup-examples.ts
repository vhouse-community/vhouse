import type { SetupCategory, SetupLink } from "./setups";

interface ExampleImage {
  file: string;
  caption: string;
  source: string;
}

export interface SetupExample {
  slug: string;
  title: string;
  summary: string;
  author: string;
  category: SetupCategory;
  repositoryUrl: string;
  outputUrl: string;
  outcome: string;
  steps: string[];
  tools: string;
  links: SetupLink[];
  images: ExampleImage[];
  license: SetupLink;
}

const hyperframes = "https://github.com/heygen-com/hyperframes";
const hyperframesFiles = `${hyperframes}/blob/b91e5bfbcb84bfdc9098acfd4909c5710f07529c`;
const mockup = "https://github.com/lunanoir21/spec-mockup-design";
const mockupFiles = `${mockup}/blob/80289ea3c0633468b7366487b99cdd96c26a47d5`;

export const setupExamples: SetupExample[] = [
  {
    slug: "ai-video-with-hyperframes",
    title: "Build a launch video with HyperFrames",
    summary: "Give a coding agent a storyboard and turn an editable HTML timeline into an MP4.",
    author: "HeyGen",
    category: "skills",
    repositoryUrl: hyperframes,
    outputUrl: "https://static.heygen.ai/hyperframes-oss/homepage/showcase/hq/website-to-launch-v1.mp4",
    outcome: "The maintainers show a product launch video built from a website. The repository also demonstrates how an object can be edited in a composition without starting the timeline over.",
    steps: [
      "Add the HyperFrames skills with `npx skills add heygen-com/hyperframes` and open the quickstart.",
      "Give the agent your footage or product screenshots, a target length, and a short storyboard. Ask it to build the composition with the HyperFrames skill.",
      "Preview the timeline. Check cuts and caption timing, then render an MP4 using the CLI guide.",
    ],
    tools: "A coding agent, the HyperFrames skill and CLI, and your own footage or product screenshots.",
    links: [
      { label: "HyperFrames quickstart", url: "https://hyperframes.heygen.com/quickstart" },
      { label: "Video skill on GitHub", url: `${hyperframesFiles}/skills/hyperframes/SKILL.md` },
    ],
    images: [{
      file: "hyperframes-edit.png",
      caption: "An edited object in a video composition from the HyperFrames docs.",
      source: `${hyperframesFiles}/docs/images/variable-object-edit/after.png`,
    }],
    license: { label: "Apache 2.0", url: "/setup-examples/hyperframes-LICENSE.txt" },
  },
  {
    slug: "design-directions-with-spec-mockup",
    title: "Compare design directions on a mockup canvas",
    summary: "Explore contrasting layouts for a widget or dashboard, then compare them in one browser view.",
    author: "lunanoir21",
    category: "design",
    repositoryUrl: mockup,
    outputUrl: "https://lunanoir21.github.io/spec-mockup-design/",
    outcome: "The author’s gallery shows a comparison canvas, a weather widget, and a CPU fan control. The examples show what changes when the same design skill is applied to very different inputs.",
    steps: [
      "Open the repository’s skill and worked examples. Give your agent the product brief, assets, and any design tokens you need to preserve.",
      "Ask for distinct design directions that change layout and hierarchy. Put the options on a shared canvas so you can compare them side by side.",
      "Open the draft at desktop and phone widths, pick a direction, and use the repository’s review steps before handing off the design.",
    ],
    tools: "A coding agent, a browser, and the Spec Mockup Design skill.",
    links: [
      { label: "Skill instructions", url: `${mockupFiles}/SKILL.md` },
      { label: "Worked examples", url: `${mockup}/tree/80289ea3c0633468b7366487b99cdd96c26a47d5/examples` },
    ],
    images: [
      { file: "shot-overview.jpg", caption: "Comparison canvas", source: `${mockupFiles}/assets/shot-overview.jpg` },
      { file: "shot-weather.jpg", caption: "Weather widget", source: `${mockupFiles}/assets/shot-weather.jpg` },
      { file: "shot-cpu.jpg", caption: "CPU fan control", source: `${mockupFiles}/assets/shot-cpu.jpg` },
    ],
    license: { label: "MIT", url: "/setup-examples/spec-mockup-design-LICENSE.txt" },
  },
];
