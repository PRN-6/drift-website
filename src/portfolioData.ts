import type { ContactChannelId, ProjectCubeId, WorkProductId } from "./types/arena.ts";

interface CubeDetail {
  id: ProjectCubeId;
  num: string;
  title: string;
  category: string;
  summary: string;
  stack: string[];
  metrics: Array<[string, string]>;
  highlights: string[];
  repoUrl: string;
}

export const CUBE_PROJECTS: CubeDetail[] = [
  {
    id: "web66",
    num: "01",
    title: "WEB66",
    category: "AST VISUALIZER & RADAR",
    summary: "Turns raw codebases into living, explorable 3D celestial orbit dependency graphs.",
    stack: ["TypeScript", "Three.js", "AST"],
    metrics: [
      ["MODULES", "48 FILES"],
      ["CYCLES", "0 FOUND"],
    ],
    highlights: ["3D orbit dependency graph", "Real-time symbol call edges", "Interactive complexity audit"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "privacy68",
    num: "02",
    title: "PRIVACY68",
    category: "EDGE AI VOICE ASSISTANT",
    summary: "100% local, zero-telemetry desktop voice automation on device silicon.",
    stack: ["Rust", "Whisper", "Local LLM"],
    metrics: [
      ["LATENCY", "42ms LOCAL"],
      ["CLOUD I/O", "0 BYTES"],
    ],
    highlights: ["On-device Whisper NPU", "Private local intent router", "Offline OS command tools"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "code68",
    num: "03",
    title: "CODE68",
    category: "AUTONOMOUS CODING AGENT",
    summary: "Cloud reasoning meets sandboxed local AST execution and terminal tooling.",
    stack: ["Python", "FastAPI", "Sandbox"],
    metrics: [
      ["ENGINE", "MULTI-AST"],
      ["CHECKS", "TYPE + E2E"],
    ],
    highlights: ["Deterministic AST diffs", "Sandboxed shell runner", "Automated build checks"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "driftfolio",
    num: "04",
    title: "DRIFT 3D",
    category: "INTERACTIVE GT-R ARENA",
    summary: "Custom WebGL showcase with 60Hz Pacejka drift physics and 6 drivable cars.",
    stack: ["React 19", "Three.js", "Tailwind"],
    metrics: [
      ["PHYSICS", "60Hz SAT"],
      ["VEHICLES", "6 DRIVABLE"],
    ],
    highlights: ["Parabolic 3D stunt ramp", "Smashable 3D typography", "Live AI tandem chaser"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
];

interface ProductDetail {
  id: WorkProductId;
  code: string;
  name: string;
  tagline: string;
  accentBadge: string;
  summary: string;
  highlights: string[];
  repoUrl: string;
}

export const PRODUCTS: ProductDetail[] = [
  {
    id: "web66",
    code: "CENTER BOARD",
    name: "WEB66",
    tagline: "AST VISUALIZER & ARCHITECTURE RADAR",
    accentBadge: "LIVE AST ORBIT",
    summary: "Turns raw codebases into living, explorable 3D celestial orbit graphs.",
    highlights: ["48-module interactive dependency radar", "Real-time symbol call edges", "Zero circular-dependency analyzer"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "privacy68",
    code: "LEFT BOARD",
    name: "PRIVACY68",
    tagline: "EDGE-NATIVE AI VOICE ASSISTANT",
    accentBadge: "42ms LOCAL SILICON",
    summary: "100% local, zero-telemetry desktop speech automation on device silicon.",
    highlights: ["On-device Whisper NPU speech capture", "Private local LLM intent routing", "Instant offline desktop command execution"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
  {
    id: "code68",
    code: "RIGHT BOARD",
    name: "CODE68",
    tagline: "AUTONOMOUS AI CODING AGENT",
    accentBadge: "SANDBOXED AST",
    summary: "Cloud reasoning meets sandboxed local AST execution and terminal tooling.",
    highlights: ["Deterministic multi-file AST edits", "Automated typecheck & runtime checks", "Isolated local shell tool runner"],
    repoUrl: "https://github.com/PRN-6?tab=repositories",
  },
];

interface ChannelInfo {
  id: ContactChannelId;
  num: string;
  label: string;
  handle: string;
  href: string;
  colorClass: string;
  description: string;
}

export const CHANNELS: ChannelInfo[] = [
  {
    id: "email",
    num: "01",
    label: "EMAIL",
    handle: "prinsonroyal1@gmail.com",
    href: "mailto:prinsonroyal1@gmail.com",
    colorClass: "text-sky-600",
    description: "Direct inbox for project inquiries, roles, or quick engineering chats.",
  },
  {
    id: "github",
    num: "02",
    label: "GITHUB",
    handle: "github.com/PRN-6",
    href: "https://github.com/PRN-6",
    colorClass: "text-emerald-600",
    description: "Explore shipped source code, open repositories, and commit history.",
  },
  {
    id: "linkedin",
    num: "03",
    label: "LINKEDIN",
    handle: "in/prinson-nazareth",
    href: "https://www.linkedin.com/in/prinson-nazareth/",
    colorClass: "text-blue-600",
    description: "Connect for full-time opportunities, architecture roles, or collaborations.",
  },
  {
    id: "x",
    num: "04",
    label: "X / TWITTER",
    handle: "@leozodiac66",
    href: "https://x.com/leozodiac66",
    colorClass: "text-red-600",
    description: "Short build logs, UI experiments, and shipping updates.",
  },
];
