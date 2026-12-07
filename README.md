# Neon Taxi

A browser-based, stylized night-time taxi driving game. Built as a portfolio
piece: strong driving feel, a neon city, and a taxi job loop.

## Stack

- [Vite](https://vite.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [Three.js](https://threejs.org/) for rendering
- [Rapier](https://rapier.rs/) (`@dimforge/rapier3d`) for physics
- Deployed to [Cloudflare Pages](https://pages.cloudflare.com/)

## Getting started

```sh
npm install
npm run dev      # local dev server
npm run build    # type-check + production build into dist/
npm run preview  # serve the production build locally
```

## Notes on the build setup

- `vite-plugin-wasm` is required because Rapier ships a WebAssembly binary
  that Vite does not bundle out of the box. This is the only extra plugin.
- The demo scene is a physics-driven cube: a Rapier `World` steps at a fixed
  60 Hz timestep and the cube's body transform is copied onto the Three.js
  mesh every frame.

## Deployment

Hosted on Cloudflare Pages via the **Git integration**: connect this repo in
the Cloudflare Pages dashboard ("Create a project" → "Connect to Git").
Use these settings:

- Production branch: `main`
- Build command: `npm run build`
- Output directory: `dist`

Every push to `main` deploys production; every pull request gets a preview
URL automatically. No secrets or extra CI needed.

SPA fallback is handled by `wrangler.jsonc`
(`assets.not_found_handling = "single-page-application"`), so no `_redirects`
file is needed — Workers-style Pages rejects the classic `/* /index.html 200`
rule as a redirect loop.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Throttle | W / ↑ | right trigger / stick up |
| Brake / reverse | S / ↓ | left trigger / stick down |
| Steer | A D / ← → | left stick |
| Handbrake | Space | A / cross |
| Tuning panel | ` (backtick) | — |

## Roadmap

1. [x] Setup — Vite + TS + Three.js + Rapier, spinning cube, CI deploy
2. [x] Box car with keyboard/gamepad input
3. [x] Vehicle physics (Rapier raycast vehicle)
4. [x] Chase camera with speed-based FOV
5. [x] Debug panel (live sliders)
6. [ ] Handling tuning (weight transfer, handbrake, drifting)
7. [ ] Engine model (gears, RPM, torque curve, telemetry)
8. [ ] Test track with lap timer
9. [ ] City (grid roads, instanced buildings)
10. [ ] Night look (neon, fog, bloom, wet roads)
11. [ ] Taxi loop (fares, tips, time limits)
12. [ ] HUD and saves
13. [ ] Traffic AI
14. [ ] Upgrades and second vehicle
15. [ ] Pressure (police/rivals, weather, day-night cycle)
16. [ ] Feedback (sound, skid marks, particles, camera shake)
17. [ ] Polish (menus, settings, trailer, README GIF)