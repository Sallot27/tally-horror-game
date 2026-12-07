# Tally

A short first-person psychological horror & puzzle game. Your sister has been counting days on the walls of a dead apartment block. Find the three numbers the way out remembers.

**Play:** https://sallot27.github.io/tally-horror-game/ — headphones recommended, about 15 minutes. Contains jump scares.

Controls: WASD move · Shift run · C crouch · F flashlight · Q violet bulb (once found) · E interact · mouse look · right-click to put back / step back.
Slow machine? Add `?quality=low` to the URL (renders at 960×540).

## Tech
- Three.js + TypeScript (Vite), locked 1920×1080 16:9 stage, ACES filmic tone mapping, soft PCF shadows, exponential fog
- Post: bloom, film grain, vignette, chromatic aberration, keyhole mask, fades
- Volumetric flashlight cone + dust motes, battery shown on the flashlight body, flicker under 20%
- All textures procedurally generated (peeling wallpaper, damp concrete, puddled linoleum) with normal + roughness maps
- All audio synthesized with Web Audio: HRTF positional sources, heartbeat tied to dread, surface-based footsteps, cassette log
- Instanced debris and books; static shadow maps refresh only when something moves
- Drop rigged `.glb` assets into `src/assets.ts` to replace the procedural proxies

## Develop
```
npm install
npm run dev
npm run build   # single-file dist/index.html
```
