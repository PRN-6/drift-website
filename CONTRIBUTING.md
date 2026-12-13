# Contributing to 3D Coastal Rally Portfolio

Thanks for checking out this project and helping improve it for everyone using it as an open-source portfolio template! Contributions of bug fixes, performance improvements, mobile/accessibility refinements, and new creative island areas are always welcome.

---

## Getting Started

1. **Fork & clone the repository:**
   ```bash
   git clone https://github.com/<your-username>/drift-website.git
   cd drift-website
   npm install
   ```
2. **Create a feature or fix branch:**
   ```bash
   git checkout -b fix/short-descriptive-name
   ```
3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Vite serves the project at `http://localhost:5173/`.

---

## Verification Checklist Before Opening a PR

Run all checks below from the repository root (`Node.js >= 22.6` recommended for `--experimental-strip-types`):

```bash
# 1. Type-check
npm run typecheck

# 2. Build production output
npm run build

# 3. Run unit tests
node --experimental-strip-types --test tests/coastalAudio.test.mjs tests/coastalFootball.test.mjs tests/coastalPush.test.mjs
```

When modifying **3D layout, physics, HUD, or styling**, also verify visually in a browser:
- Desktop viewport (`1280×720`) and narrow mobile viewport (`390×844`).
- Driving across roads, river/lagoon fords, and into interactive stops (`About`, `Work`, `Projects`, `Socials`, `Contact`, `Controls`, `Football pitch`, `Firefly Lantern`, `Reef Xylophone`, `Paper Airfield`, `UFO Crash`).
- Zero console errors or WebGL shader warnings.

---

## Project Conventions

- **Keep portfolio data decoupled:** Put customizable text, projects, links, and resume settings in `src/portfolioData.ts` rather than hardcoding personal info inside 3D engine modules.
- **Dispose GPU resources cleanly:** Any Three.js `BufferGeometry`, `Material`, `Texture`, or `InstancedMesh` created by a module should be disposed inside its `dispose()` method.
- **Stay light inside the frame loop:** Avoid creating new `THREE.Vector3`, `THREE.Quaternion`, `THREE.Matrix4`, or temporary arrays inside `step()` / `update()` render loops—reuse scratch objects outside the loop.
- **Deterministic world placement:** Use `makeDeterministicRng` from `src/engine/folioCanopy.ts` when scattering trees, bushes, debris, or terrain variation so scenes stay reproducible and testable.
- **Respect reduced motion & typing guards:** Gate heavy animations cleanly for `prefers-reduced-motion` and avoid hijacking keyboard driving shortcuts when a user is typing inside an `<input>` or `<textarea>` (e.g., the Contact form).
- **Update or add tests:** When changing physics (`carPhysics.ts`, `coastalPush.ts`), football goal detection (`coastalFootball.ts`), flower crushing (`coastalHeroGarden.ts`), or audio (`coastalAudio.ts`), update or extend the tests in `tests/`.

---

## Great Areas for Contributions

- Vehicle tuning presets, alternate paint liveries, or camera modes
- Performance optimizations for lower-end mobile GPUs
- Keyboard/screen-reader accessibility and reduced-motion polish
- New optional interactive island stops or mini-games that cleanly toggle or extend `src/engine/`

---

## Pull Request Process

1. Keep PRs focused on a single bug fix or feature.
2. Describe what changed, why, and how it was tested—and include before/after screenshots or short clips for visual or 3D changes.
3. Ensure `npm run typecheck`, `npm run build`, and all tests in `tests/` pass cleanly before pushing.
