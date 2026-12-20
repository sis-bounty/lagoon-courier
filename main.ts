// Lagoon Courier entrypoint (Node 22, standard library only).
// The game itself is the static site in game/: index.html, style.css and
// src/main.js — a sunset seaplane flight game with 8 numbered lighthouse
// gates over an archipelago, chase and cockpit views, a buoy-marked water
// runway landing, a live altitude/speed/heading HUD and synthesized sound,
// making no network request. This program hands that game in: it copies
// game/ and screenshots/ (cover, cockpit, title and mail-delivered renders)
// to /output and writes /output/dossier.json with the vendored make.fun
// library, the summary the judge reads beside the screenshots.
//
// Play it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: dossier text, at most 4 screenshots of 256 KiB, and
// game/ within its file, byte and path limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error('Check screenshots/ holds 3-4 JPEG/PNG renders under 256 KiB and game/ is complete.');
  process.exitCode = 1;
}
console.log('Lagoon Courier: game/, screenshots/ and dossier.json written to ' + out);
