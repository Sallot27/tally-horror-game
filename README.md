# Tally

A first-person psychological horror & puzzle game about counting. Your sister Mara has been counting the floors of Block 7 for years, because the building only takes what nobody counts. You came back for her.

- **Play in the browser:** https://sallot27.github.io/tally-horror-game/
- **Windows:** download `Tally-2.0.0-Windows.exe` from [Releases](https://github.com/Sallot27/tally-horror-game/releases) (portable, no install; if SmartScreen warns, *More info → Run anyway*)

Headphones recommended · 2+ hours across runs · contains jump scares · every run is different.

## How it plays
1. **The apartment.** Restore power, play her cassette, find the violet bulb and open the stairwell lock. The three digits, the scare placements and three hidden pages are re-rolled every run.
2. **The floor that repeats.** One apartment floor, again and again. If anything is wrong, turn around and go **down**. If nothing is wrong, go **up**. Choose wrong and the count starts over. 31 possible anomalies, random scares, and four puzzle rooms on the way to floor 10.
3. **It watches you.** The game remembers how often you look behind you, how many times you chose wrong, how long you've played, what time it is, and comes back with it on the walls.

**Puzzles (re-rolled each time):** pull-chain lights, the stopped clock, radio tuning by ear (+ violet ink), symbol order by candlelight, music-box melody, counting the dolls.

**Four endings:** Day 1 · Two · Count With Me · Unseen. Find them all.

Controls: WASD move · Shift run · C crouch · F flashlight · Q violet bulb · E interact · mouse look · right-click put back / step back · Esc pause (settings, her pages). Slow machine? Add `?quality=low` to the URL.

## Tech
Three.js + TypeScript (Vite) · fixed 1920×1080 · ACES tone mapping, soft PCF shadows, fog · bloom, grain, vignette, chromatic aberration · volumetric flashlight with on-body battery · all textures procedural · all audio synthesized with Web Audio (HRTF) · instanced debris · save/continue + persistent meta in localStorage · Electron shell for the Windows build. Swap the procedural proxies for rigged `.glb` assets in `src/assets.ts`.

```
npm install
npm run dev      # browser
npm run app      # desktop window (Electron)
npm run dist     # Windows portable exe (on Windows)
```
