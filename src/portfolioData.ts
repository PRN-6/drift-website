import type { SocialId, WorkProductId } from "./types/arena.ts";

export interface StackTool {
  title: string;
  role: string;
}

export interface ProductDetail {
  id: WorkProductId;
  code: string;
  number: string;
  name: string;
  category: string;
  tagline: string;
  accentBadge: string;
  summary: string;
  command: string;
  image: string;
  highlights: string[];
  github: string;
  demo: string;
  repoUrl: string;
}

export interface ShowcaseProject {
  id: string;
  num: string;
  title: string;
  tagline: string;
  tags: string[];
  github?: string;
  demo?: string;
  image: string | null;
}

export interface CodingProfile {
  id: SocialId;
  num: string;
  label: string;
  handle: string;
  href: string;
  description: string;
}

export interface WorkshopExhibit {
  id: string;
  title: string;
  sign: string;
  domain: string;
  category: string;
  tagline: string;
  tags: string[];
  image: string | null;
  command?: string;
  github?: string;
  demo?: string;
  accent: string;
}

export const ABOUT_PROFILE = {
  name: "Prinson Royal Nazareth",
  role: "Developer & Builder",
  headline: "I love clean code, thoughtful typography, modern developer tooling, and self-hosted software where you own your data.",
  bio: "I'm a developer with a deep passion for building clean, performant, and user-focused digital experiences across 3D web, local AI voice assistants, and autonomous developer tools.",
  quote: "If I don't have to do it, I won't. If I have to do it, I'll make it quick.",
  quoteAuthor: "Houtarou Oreki",
  location: "India",
  email: "prinsonroyal1@gmail.com",
  contactEndpoint: "https://formsubmit.co/ajax/prinsonroyal1@gmail.com",
  resumeUrl: "/resume.pdf",
  resumeFilename: "Prinson_Nazareth_Resume.pdf",
  chaiUrl: "https://buymeachai.ezee.li/prinson",
  siteUrl: "https://prinson.is-a.dev/",
} as const;

export const STACK_TOOLS: readonly StackTool[] = [
  { title: "Python", role: "Scripting & automation" },
  { title: "FastAPI", role: "Python API services" },
  { title: "TypeScript", role: "Typed web development" },
  { title: "JavaScript", role: "Browser & server scripting" },
  { title: "React", role: "Component-based interfaces" },
  { title: "Three.js", role: "Real-time 3D graphics" },
  { title: "Node.js", role: "Server-side JavaScript" },
  { title: "Rust", role: "Systems programming" },
  { title: "MongoDB", role: "Document storage" },
  { title: "Tailwind CSS", role: "Interface styling" },
  { title: "Docker", role: "Containerized environments" },
];

export const PRODUCTS: ProductDetail[] = [
  {
    id: "web66",
    code: "FLAGSHIP 01",
    number: "01",
    name: "Web66",
    category: "AST Visualizer & Architecture Radar",
    tagline: "AST VISUALIZER & ARCHITECTURE RADAR",
    accentBadge: "NPX @LEOZODIAC/WEB66",
    summary: "Turns raw codebases into living, explorable 3D celestial orbit graphs.",
    command: "npx @leozodiac/web66",
    image: "/portfolio/p6.webp",
    highlights: [
      "Zero-dependency multi-language AST analysis",
      "Real-time 3D celestial orbit & symbol call visualizer",
      "Instant single-command local server inspection",
    ],
    github: "https://github.com/PRN-6/web66",
    demo: "https://prn-6.github.io/web66/",
    repoUrl: "https://github.com/PRN-6/web66",
  },
  {
    id: "privacy68",
    code: "FLAGSHIP 02",
    number: "02",
    name: "privacy68",
    category: "Edge-Native AI Voice Assistant",
    tagline: "EDGE-NATIVE AI VOICE ASSISTANT",
    accentBadge: "48ms LOCAL SILICON",
    summary: "100% local, zero-telemetry desktop speech automation on device silicon.",
    command: "git clone https://github.com/PRN-6/privacy68.git",
    image: "/portfolio/p5.webp",
    highlights: [
      "100% offline Silero VAD + local neural speech models",
      "Sub-50ms wake word & voice command latency",
      "Private local intent router with zero cloud telemetry",
    ],
    github: "https://github.com/PRN-6/privacy68",
    demo: "https://prn-6.github.io/PRIVACY68/index.html",
    repoUrl: "https://github.com/PRN-6/privacy68",
  },
  {
    id: "code68",
    code: "FLAGSHIP 03",
    number: "03",
    name: "Code68",
    category: "Autonomous AI Coding Agent",
    tagline: "AUTONOMOUS AI CODING AGENT",
    accentBadge: "CLOUD + LOCAL AST",
    summary: "Cloud reasoning meets sandboxed local AST execution and terminal tooling.",
    command: "pip install git+https://github.com/PRN-6/code68.git",
    image: "/portfolio/p7.webp",
    highlights: [
      "Surgical file edits and symbol searches directly in terminal",
      "Cloud intelligence paired with sandboxed local commands",
      "Automated test & verification workflows (zero local GPU needed)",
    ],
    github: "https://github.com/PRN-6/code68",
    demo: "https://prn-6.github.io/code68/",
    repoUrl: "https://github.com/PRN-6/code68",
  },
];

export const SHOWCASE_PROJECTS: ShowcaseProject[] = [
  {
    id: "aurelle",
    num: "01",
    title: "AURELLE",
    tagline: "Explore model portfolios in a 3D gallery and switch between casting photos and finished campaigns.",
    tags: ["Three.js", "TypeScript", "WebGL"],
    demo: "https://agency-project-eight.vercel.app/",
    image: null,
  },
  {
    id: "swarm66",
    num: "02",
    title: "swarm66",
    tagline: "Autonomous multi-agent cursor orchestration & spatial telemetry.",
    tags: ["TypeScript", "WebSockets", "NPM Package"],
    github: "https://github.com/PRN-6/swarm66",
    demo: "https://prn-6.github.io/swarm66/",
    image: null,
  },
  {
    id: "workspace68",
    num: "03",
    title: "workspace68",
    tagline: "Visual drag-and-drop builder with AI layout synthesis & React export.",
    tags: ["React", "Zustand", "@dnd-kit", "JSZip"],
    github: "https://github.com/PRN-6/workspace68",
    demo: "https://workspace68.vercel.app/",
    image: "/portfolio/p4.webp",
  },
  {
    id: "programmer66",
    num: "04",
    title: "programmer66",
    tagline: "Autonomous 3D drone simulator, Python AST runtime & multiplayer arena.",
    tags: ["Three.js", "Monaco", "Python AST"],
    github: "https://github.com/PRN-6/programmer66",
    demo: "https://programmer66.vercel.app/",
    image: null,
  },
  {
    id: "astrix",
    num: "05",
    title: "Astrix",
    tagline: "Real-time event management, registrations & dynamic schedules.",
    tags: ["React", "Tailwind CSS", "Vite"],
    github: "https://github.com/PRN-6/Astrix",
    demo: "https://astrix2k26.vercel.app/",
    image: "/portfolio/p3.webp",
  },
  {
    id: "3d-website",
    num: "06",
    title: "3D-website",
    tagline: "Interactive 3D spatial web experience built with React, GSAP & Three.js.",
    tags: ["Three.js", "React", "Node.js", "WebGL"],
    github: "https://github.com/PRN-6/3D-website",
    demo: "https://3-d-website-blond.vercel.app/",
    image: "/portfolio/p2.webp",
  },
  {
    id: "portfolio66",
    num: "07",
    title: "PORTFOLIO66",
    tagline: "Creative portfolio template with swarm assembly and local visual CMS.",
    tags: ["React 19", "TypeScript", "Visual CMS"],
    github: "https://github.com/PRN-6/portfolio66",
    demo: "https://portfolio66-fawn.vercel.app/",
    image: null,
  },
  {
    id: "omarchy-asanagi-theme",
    num: "08",
    title: "Asanagi Umi Theme",
    tagline: "Dark minimalist anime desktop theme for Omarchy OS, Hyprland & Arch Linux.",
    tags: ["Linux", "Hyprland", "Waybar", "Omarchy OS"],
    github: "https://github.com/PRN-6/omarchy-asanagi-theme",
    image: null,
  },
  {
    id: "portfolio",
    num: "09",
    title: "Portfolio",
    tagline: "Minimalist typography-driven personal site with animated art & particles.",
    tags: ["React 19", "Tailwind v4", "Vite"],
    github: "https://github.com/PRN-6/PORTFOLIO-3",
    demo: "https://prinson.is-a.dev/",
    image: "/portfolio/p1.webp",
  },
];

export const WORKSHOP_EXHIBITS: WorkshopExhibit[] = [
  ...PRODUCTS.map((p, i) => ({
    id: p.id,
    title: p.name,
    sign: p.name,
    domain: (p.demo || p.github).replace(/^https?:\/\//, "").replace(/\/$/, ""),
    category: p.category,
    tagline: p.summary,
    tags: [p.number, "Flagship", p.accentBadge],
    image: p.image,
    github: p.github,
    demo: p.demo,
    accent: ["#4ade80", "#f43f5e", "#a78bfa"][i % 3],
  })),
  ...SHOWCASE_PROJECTS.map((p, i) => ({
    id: p.id,
    title: p.title,
    sign: p.title.length > 11 ? p.title.replace(/ /g, "\n") : p.title,
    domain: (p.demo || p.github || "github.com/PRN-6").replace(/^https?:\/\//, "").replace(/\/$/, ""),
    category: "Archive Project",
    tagline: p.tagline,
    tags: p.tags,
    image: p.image,
    github: p.github,
    demo: p.demo,
    accent: ["#67d5f7", "#ffb624", "#f97316", "#c084fc", "#ef4444", "#ec4899", "#22d3ee", "#94a3b8", "#facc15"][i % 9],
  })),
];

export const CODING_PROFILES: CodingProfile[] = [
  {
    id: "github",
    num: "01",
    label: "GITHUB",
    handle: "@PRN-6",
    href: "https://github.com/PRN-6",
    description: "Explore shipped source code, open repositories, and commit history.",
  },
  {
    id: "linkedin",
    num: "02",
    label: "LINKEDIN",
    handle: "in/prinson-nazareth",
    href: "https://www.linkedin.com/in/prinson-nazareth/",
    description: "Connect for full-time opportunities, architecture roles, or collaborations.",
  },
  {
    id: "leetcode",
    num: "03",
    label: "LEETCODE",
    handle: "YFOPWWiMMB",
    href: "https://leetcode.com/u/YFOPWWiMMB/",
    description: "Algorithmic problem solving and data structure practice.",
  },
  {
    id: "hackerrank",
    num: "04",
    label: "HACKERRANK",
    handle: "prinsonroyal2",
    href: "https://www.hackerrank.com/profile/prinsonroyal2",
    description: "Coding challenges and verified skill tracks.",
  },
  {
    id: "x",
    num: "05",
    label: "X / TWITTER",
    handle: "@LeoZodiac66",
    href: "https://x.com/LeoZodiac66",
    description: "Short build logs, UI experiments, and shipping updates.",
  },
  {
    id: "email",
    num: "06",
    label: "EMAIL",
    handle: "prinsonroyal1@gmail.com",
    href: "mailto:prinsonroyal1@gmail.com",
    description: "Direct inbox for project inquiries, roles, or quick engineering chats.",
  },
];
