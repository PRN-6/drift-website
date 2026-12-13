# 3D Coastal Rally Portfolio

An open-source, interactive **3D coastal rally portfolio template** built with React, TypeScript, Three.js, GSAP, Tailwind CSS, and Vite.

Visitors land on a live hero dashboard and can browse your bio, socials, projects, and flagship work right away—or click **PLAY THE GAME** to drop a `#06` rally truck onto a drivable 3D island packed with interactive portfolio stops and playable side quests.

- **Live Demo:** https://drift-website-five.vercel.app/
- **Repository:** https://github.com/PRN-6/drift-website
- **Walkthrough Short Film:** [`showcase/website-walkthrough.mp4`](showcase/website-walkthrough.mp4) (`1280×720`, 30 fps MP4)

![Intro Dashboard with #06 Rally Truck](showcase/01-intro-projects.png)

---

## Showcase Gallery

| Start Gate & 3D Entrance Letters | Full Island Map (`M`) |
| --- | --- |
| ![Start Gate & PRINSON 3D Letters](showcase/04-start-and-prinson-letters.png) | ![Island Atlas Map](showcase/03-island-map.png) |

| Work 3D Service Bay | Projects 3D Garage |
| --- | --- |
| ![Work 3D Showcase](showcase/07-work-service-bay-3d.png) | ![Projects 3D Garage](showcase/08-projects-garage-3d.png) |

| Controls Blue-Flower Shrine | Muddy Football Pitch & Scoreboard |
| --- | --- |
| ![Controls Shrine](showcase/12-controls-shrine-3d.png) | ![Football Pitch & Scoreboard](showcase/14-football-pitch.png) |

| Reef Xylophone & Paper Airfield | Southeast UFO Crash Crater |
| --- | --- |
| ![Reef Xylophone](showcase/16-reef-xylophone.png) | ![UFO Crash Site](showcase/18-ufo-crash-site.png) |

| Paper Glider Launch | Off-Road Rally Mud & Sand Trails |
| --- | --- |
| ![Paper Airfield](showcase/17-paper-airfield.png) | ![Rally Mud & Dust](showcase/19-rally-dirt-and-mud.png) |

All `19` screenshots and the walkthrough short film are available in [`showcase/`](showcase).

---

## Features

### Interactive Portfolio Stops
- **Intro Dashboard:** Settled hero stage with your 3D truck, bio, quote, clickable social badges, resume link, and tabbed **Projects / Work** cards (swipeable on mobile).
- **Work 3D Service Bay & Projects Garage:** Drive up and press `Enter` (or `E`) to sweep the camera into interactive 3D showrooms with project cycling, live links, repo links, and CLI copy actions.
- **About Podium, Socials Plaza & Contact Radio Trailer:** Checkered driver's podium, animated 3D social sculptures, and a northern radio trailer featuring a validated contact form alongside social channels.
- **Controls Shrine:** Cobalt blue flower meadow with a carved statue and live key-binding monitor where driving tires flatten blossoms in place.

### Playable Island World & Physics
- **Rally Island & Shallow River Fords:** Continuous golden sandy dirt roads, muddy puddles that splash and coat your truck's tires and chassis, clean lagoon/river crossings that wash dirt away, jump ramps, and pushable roadside props.
- **Side Quests:**
  - **Football Pitch:** Push the muddy ball between goals with a live HUD + 3D scoreboard and touchline ball reset.
  - **Reef Xylophone:** Drive across rainbow coastal bars to chime notes or trigger a full melody sweep.
  - **Paper Airfield:** Launch folded paper gliders from a copper-wheeled catapult.
  - **Firefly Lantern:** Release glowing fireflies into the dusk clearing.
  - **UFO Crash Site:** Explore a scorched SE impact crater with a torn-alloy saucer, pilot, rising volumetric smoke plumes, sparks, and pushable wreckage parts.
- **Island Map (`M`) & Audio (`N`):** Fast-travel navigation overlay with procedural Web Audio sound synthesis for the engine, wind, ocean waves, mud/water splashes, collisions, and chimes.

---

## Controls

| Action | Keyboard | Mouse / Touch |
| --- | --- | --- |
| Drive / Steer | `W` `A` `S` `D` or Arrow keys | On-screen paddles (`GAS`, `REV`, `<`, `>`) |
| Handbrake Drift | `Space` | `DRIFT` button |
| Interact / Open Nearby Area | `Enter` or `E` | Tap/click the `Enter` prompt pill |
| Island Map (Fast Travel) | `M` | `Map` button |
| Mute / Unmute Audio | `N` | Sound toggle |
| Respawn Truck & Reset Props | `R` | Reset control |
| Close Active Modal / Booth | `Esc` | Close button (`×`) |
| Zoom Camera | Scroll wheel | Pinch gesture |

---

## Use This Template for Your Own Portfolio

You can fork and customize this project cleanly for your own site by editing a handful of files:

1. **Profile, Stack, Products, Projects & Socials** — Edit [`src/portfolioData.ts`](src/portfolioData.ts):
   - `ABOUT_PROFILE` (name, role, bio, quote, email, `contactEndpoint`, resume filename, site URL)
   - `STACK_TOOLS` (tech stack cards in the About modal)
   - `PRODUCTS` & `SHOWCASE_PROJECTS` (flagship Work items and Archive Projects shown in the intro tabs and 3D booths)
   - `CODING_PROFILES` (GitHub, LinkedIn, LeetCode, HackerRank, X/Twitter, Email links)
2. **Page Title & Resume** — Update `<title>` in [`index.html`](index.html), replace [`public/resume.pdf`](public/resume.pdf), [`public/icon.png`](public/icon.png), and preview thumbnails in `public/portfolio/`.
3. **Entrance 3D Letters** — Update `WORD` in [`src/engine/coastalNameLetters.ts`](src/engine/coastalNameLetters.ts) to spell your own name or brand at the starting gate.
4. **Deploy Anywhere** — Run `npm run build` and deploy `dist/` statically to Vercel, Netlify, Cloudflare Pages, or GitHub Pages.

---

## Quick Start

### Prerequisites
- **Node.js `>= 22.6`** (used for native TypeScript stripping in unit tests)
- **npm**

### Install & Run Locally
```bash
git clone https://github.com/PRN-6/drift-website.git
cd drift-website
npm install
npm run dev
```
Open `http://localhost:5173/` in your browser.

### Scripts & Verification
```bash
# Type-check with TypeScript
npm run typecheck

# Production bundle build (outputs to dist/)
npm run build

# Preview production bundle locally
npm run preview

# Run unit tests (audio synthesis, football scoring, pushable props & flowers)
node --experimental-strip-types --test tests/coastalAudio.test.mjs tests/coastalFootball.test.mjs tests/coastalPush.test.mjs
```

---

## Project Structure

```text
├── public/                 # Static assets, 3D GLB/texture packs, portfolio previews, resume.pdf
├── showcase/               # Rendered screenshots and walkthrough MP4 video
├── src/
│   ├── assets/             # Embedded fonts and architectural lettering data
│   ├── components/         # IntroScreen, IslandPanel (map, about, contact, controls), MobileControls
│   ├── engine/             # Three.js world, physics, shaders, audio, UFO crash, football, roads & props
│   ├── hooks/              # Responsive pointer/touch control detection
│   ├── types/              # Shared TypeScript interfaces
│   ├── App.tsx             # Top-level state, keyboard shortcuts & HUD overlays
│   ├── portfolioData.ts    # All customizable portfolio content & project exhibits
│   └── styles.css          # Theme styles, responsive mobile layout & showcase HUD
├── tests/                  # Node test suites covering audio, football scoring, and prop physics
├── CONTRIBUTING.md
├── package.json
└── vite.config.ts
```

---

## Credits & Inspiration

- Inspired by creative 3D web experiences such as Bruno Simon's Folio (`folio-2025`), rebuilt around an original off-road coastal rally layout, custom `#06` rally truck livery, physics systems, and interactive portfolio booths.

---

Contributions, forks, custom island themes, and improvements are welcome—see [CONTRIBUTING.md](CONTRIBUTING.md) to get started.
