import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SKY_BIOMES,
  computeComboMultiplier,
  computeDraftScore,
  computeJoystickVector,
  computeRingScore,
  computeTiltVector,
  createDefaultModifiers,
  pickUpgradeChoices,
  project3D,
} from '../js/rules.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// 1. 3D Perspective Projection Math
const centerProj = project3D({ wx: 0, wy: 0, wz: 520, width: 960, height: 600, fov: 520 });
assert.deepEqual(centerProj, { sx: 480, sy: 300, scale: 1 });
assert.equal(project3D({ wx: 0, wy: 0, wz: 5 }), null, 'points behind/too close to camera clip cleanly');

const rightProj = project3D({ wx: 100, wy: 0, wz: 520, width: 960, height: 600, fov: 520 });
assert.equal(rightProj.sx, 580);

// 2. Combo, Ring & Slipstream Draft Scoring (Zero Combat)
assert.equal(computeComboMultiplier(0), 1);
assert.equal(computeComboMultiplier(6), 1.5);
assert.equal(computeRingScore(6, false, 100), 150);
assert.equal(computeRingScore(6, true, 100), 225);
assert.equal(computeDraftScore(0, false), 180);
assert.equal(computeDraftScore(0, true), 450);

// 3. Phone Tilt / Rotation Math
const neutral = computeTiltVector({ beta: 46, gamma: 1, baseBeta: 45, baseGamma: 0, deadzone: 3.5 });
assert.deepEqual(neutral, { x: 0, y: 0 });
const tiltRight = computeTiltVector({ beta: 45, gamma: 20, baseBeta: 45, baseGamma: 0, sensitivity: 1.0 });
assert.ok(tiltRight.x > 0.5 && tiltRight.x <= 1);
const landscapeTilt = computeTiltVector({ beta: 65, gamma: 0, baseBeta: 45, baseGamma: 0, screenAngle: 90 });
assert.ok(landscapeTilt.x > 0.5);

// 4. Virtual Joystick Math
assert.deepEqual(computeJoystickVector(2, 2, 48, 0.12), { x: 0, y: 0, magnitude: 0 });
const joyFull = computeJoystickVector(100, 0, 48, 0.12);
assert.ok(Math.abs(joyFull.x - 1) < 0.001 && Math.abs(joyFull.y) < 0.001);

// 5. Upgrades & Biomes
assert.equal(SKY_BIOMES.length, 4);
const picks = pickUpgradeChoices(3);
assert.equal(picks.length, 3);
const mods = createDefaultModifiers();
picks[0].apply(mods, { hp: 50, maxHp: 100, shield: 1 });

// 6. Local Pokémon Data & Cached Asset Integrity
const dataPath = path.join(ROOT, 'data', 'pokemon.json');
const pokeData = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
assert.ok(pokeData.playable.length >= 6);
for (const entry of pokeData.playable) {
  const backFull = path.join(ROOT, entry.backSprite);
  assert.ok(fs.existsSync(backFull), `missing cached back sprite: ${entry.backSprite}`);
  assert.ok(fs.statSync(backFull).size > 5000);
}
for (const entry of [...pokeData.playable, ...pokeData.enemies, ...pokeData.bosses]) {
  const full = path.join(ROOT, entry.sprite);
  assert.ok(fs.existsSync(full), `missing cached sprite: ${entry.sprite}`);
  assert.ok(fs.statSync(full).size > 1000);
}

console.log('ALL 3D FLIGHT UNIT & ASSET TESTS PASSED (Zero Shooting Mode)');
