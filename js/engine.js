/**
 * 60 FPS High-DPI 3D-Perspective Pokémon Flying Engine (Zero Shooting).
 * Supports seamless live switching between:
 *   - Third-Person Chase View ('third'): Fly behind your real Pokémon with banking & wing-trails
 *   - First-Person Rider View ('first'): Immersive cockpit view with horizon roll, pitch ladder & radial wind
 */

import {
  SKY_BIOMES,
  computeComboMultiplier,
  computeDraftScore,
  computeRingScore,
  createDefaultModifiers,
  pickUpgradeChoices,
  project3D,
} from './rules.js';

const WORLD_BOUND_X = 320;
const WORLD_BOUND_Y = 190;
const SPAWN_Z = 1850;
const PLAYER_Z = 155;

export class PokeSkyEngine {
  constructor({ canvas, data, sprites, audio, input, callbacks }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.data = data;
    this.sprites = sprites;
    this.audio = audio;
    this.input = input;
    this.callbacks = callbacks || {};

    this.width = 960;
    this.height = 600;
    this.dpr = 1;

    this.state = 'menu'; // 'menu' | 'playing' | 'paused' | 'upgrade' | 'gameover' | 'victory'
    this.cameraMode = 'third'; // 'third' | 'first'
    this.camBlend = 0; // 0 = third-person, 1 = first-person
    this.reducedShake = false;
    this.shakeTime = 0;
    this.shakeMag = 0;

    this.selectedPokemon = data.playable[0];
    this.resetWorld();

    this._lastTime = 0;
    this._rafId = null;
    this._boundResize = () => this.resize();
    window.addEventListener('resize', this._boundResize);
    this.resize();
  }

  resize() {
    const rect = this.canvas.parentElement
      ? this.canvas.parentElement.getBoundingClientRect()
      : { width: window.innerWidth, height: window.innerHeight };
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(420, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setSelectedPokemon(slug) {
    const found = this.data.playable.find((p) => p.slug === slug);
    if (found) this.selectedPokemon = found;
  }

  setCameraMode(mode) {
    this.cameraMode = mode === 'first' ? 'first' : 'third';
    this.callbacks.onCameraChange?.(this.cameraMode);
  }

  toggleCameraMode() {
    this.setCameraMode(this.cameraMode === 'third' ? 'first' : 'third');
    if (this.state === 'playing') {
      this._notifyBanner(
        this.cameraMode === 'first' ? 'First-Person View' : 'Third-Person View',
        this.cameraMode === 'first' ? 'Rider Perspective • Horizon Flight HUD' : `Chase Camera • ${this.player.spec.name}`
      );
    }
    return this.cameraMode;
  }

  setReducedShake(val) {
    this.reducedShake = Boolean(val);
  }

  resetWorld() {
    const p = this.selectedPokemon || this.data.playable[0];
    this.zoneIndex = 0;
    this.distance = 0;
    this.zoneDistance = 0;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.ringsCollected = 0;
    this.draftsCompleted = 0;
    this.pokedexLogged = new Set();
    this.time = 0;
    this.modifiers = createDefaultModifiers();

    this.player = {
      spec: p,
      x: 0, // 3D world X
      y: 0, // 3D world Y (negative = higher altitude)
      vx: 0,
      vy: 0,
      hp: p.maxHp,
      maxHp: p.maxHp,
      shield: 1,
      invuln: 0,
      dashCooldown: 0,
      dashTimer: 0,
      barrelSpin: 0,
      specialCharge: 50,
      specialTimer: 0,
      bankAngle: 0,
      pitchAngle: 0,
      speedBoost: 0,
      trailL: [],
      trailR: [],
    };

    this.rings = [];
    this.clouds3d = [];
    this.storms = [];
    this.wildFlyers = [];
    this.pickups = [];
    this.particles = [];
    this.floaters = [];
    this.legendFlyby = null;
    this.legendSpawnedForZone = false;

    this.ringSpawnTimer = 0.4;
    this.stormSpawnTimer = 2.4;
    this.wildSpawnTimer = 2.8;
    this.pickupSpawnTimer = 5.5;
    this.slalomPhase = 0;

    this._initAtmosphere();
  }

  _initAtmosphere() {
    this.clouds3d = [];
    for (let i = 0; i < 28; i++) {
      this.clouds3d.push({
        x: (Math.random() - 0.5) * 1400,
        y: (Math.random() - 0.5) * 700,
        z: 180 + Math.random() * 1700,
        size: 55 + Math.random() * 95,
      });
    }
    this.stars = Array.from({ length: 56 }, () => ({
      x: (Math.random() - 0.5) * 2.2,
      y: -Math.random() * 0.95,
      r: 0.9 + Math.random() * 1.8,
      twinkle: Math.random() * Math.PI * 2,
    }));
    this.windStreaks = Array.from({ length: 24 }, () => ({
      angle: Math.random() * Math.PI * 2,
      dist: 0.15 + Math.random() * 0.85,
      speed: 0.8 + Math.random() * 1.1,
    }));
  }

  startRun(pokemonSlug) {
    if (pokemonSlug) this.setSelectedPokemon(pokemonSlug);
    this.resetWorld();
    this.state = 'playing';
    this.input.clearTransientInputs();
    this.audio.unlock();
    this.audio.startBgm();
    this._emitHud(true);
    this._notifyBanner(`Zone 1: ${SKY_BIOMES[0].name}`, SKY_BIOMES[0].subtitle);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.clearTransientInputs();
    this.callbacks.onStateChange?.('paused');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.input.clearTransientInputs();
    this._lastTime = performance.now();
    this.callbacks.onStateChange?.('playing');
  }

  returnToMenu() {
    this.state = 'menu';
    this.input.clearTransientInputs();
    this.audio.stopBgm();
    this.resetWorld();
    this.callbacks.onStateChange?.('menu');
  }

  applyUpgrade(upgrade) {
    if (this.state !== 'upgrade') return;
    upgrade.apply(this.modifiers, this.player);
    this.audio.playHeal();
    this.zoneIndex += 1;
    this.zoneDistance = 0;
    this.legendFlyby = null;
    this.legendSpawnedForZone = false;
    this.storms = [];
    this.state = 'playing';
    this.input.clearTransientInputs();
    const biome = this.getBiome();
    this._notifyBanner(`Zone ${this.zoneIndex + 1}: ${biome.name}`, biome.subtitle);
    this.callbacks.onStateChange?.('playing');
    this._emitHud(true);
  }

  getBiome() {
    return SKY_BIOMES[Math.min(SKY_BIOMES.length - 1, this.zoneIndex)];
  }

  triggerDash() {
    if (this.state !== 'playing') return;
    const pl = this.player;
    if (pl.dashCooldown > 0 || pl.dashTimer > 0) return;
    pl.dashTimer = 0.52;
    pl.invuln = Math.max(pl.invuln, 0.62);
    pl.dashCooldown = 1.8 * this.modifiers.dashCooldownMult;
    pl.speedBoost = 280;
    this.audio.playDash();
    this._triggerShake(4, 0.16);
    this._addFloater(this.width * 0.5, this.height * 0.42, 'AERIAL BOOST!', pl.spec.accent, 16);
  }

  triggerSpecial() {
    if (this.state !== 'playing') return;
    const pl = this.player;
    if (pl.specialCharge < 100) return;

    pl.specialCharge = 0;
    pl.specialTimer = 4.2;
    pl.invuln = Math.max(pl.invuln, 4.2);
    pl.speedBoost = 320;
    this.audio.playSpecial();
    this._triggerShake(7, 0.28);
    this._addFloater(
      this.width * 0.5,
      this.height * 0.34,
      `${pl.spec.specialName.toUpperCase()}!`,
      pl.spec.accent,
      22
    );

    const slug = pl.spec.slug;
    if (slug === 'dragonite') {
      pl.shield = Math.min(4, pl.shield + 1);
      this._addFloater(this.width * 0.5, this.height * 0.44, '+1 WIND SHIELD', '#38bdf8', 15);
    } else if (slug === 'togekiss') {
      pl.hp = Math.min(pl.maxHp, pl.hp + 30);
      this._addFloater(this.width * 0.5, this.height * 0.44, '+30 STAMINA', '#4ade80', 15);
    } else if (slug === 'rayquaza') {
      // Transform all storm clouds ahead into sparkling golden rings!
      for (const s of this.storms) {
        this.rings.push({ x: s.x, y: s.y, z: s.z, r: 58, pulse: 0, bonus: true });
      }
      this.storms = [];
      this._addFloater(this.width * 0.5, this.height * 0.44, 'STORMS → GOLDEN RINGS!', '#10b981', 16);
    }
    this._emitHud(true);
  }

  startLoop() {
    if (this._rafId !== null) return;
    this._lastTime = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTime) / 1000));
      this._lastTime = now;
      this.update(dt);
      this.render();
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  _getCurrentForwardSpeed() {
    const biome = this.getBiome();
    const pl = this.player;
    const base = biome.cruiseSpeed * (0.85 + pl.spec.speed / 1200);
    const specialFactor =
      pl.specialTimer > 0 && pl.spec.slug === 'togekiss' ? 0.78 : pl.specialTimer > 0 ? 1.38 : 1.0;
    return (base + pl.speedBoost) * specialFactor;
  }

  update(dt) {
    this.time += dt;
    const targetBlend = this.cameraMode === 'first' ? 1 : 0;
    this.camBlend += (targetBlend - this.camBlend) * Math.min(1, 9 * dt);

    const forwardSpeed = this.state === 'playing' ? this._getCurrentForwardSpeed() : 165;

    // 3D clouds always rush smoothly past camera
    for (const c of this.clouds3d) {
      c.z -= forwardSpeed * dt;
      if (c.z < 20) {
        c.z = SPAWN_Z + Math.random() * 250;
        c.x = (Math.random() - 0.5) * 1400;
        c.y = (Math.random() - 0.5) * 700;
      }
    }

    if (this.state !== 'playing') return;

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);

    // Distance & Zone Progression
    const dz = forwardSpeed * dt;
    this.distance += dz * 0.5;
    this.zoneDistance += dz * 0.5;

    const biome = this.getBiome();
    if (!this.legendSpawnedForZone && this.zoneDistance >= biome.distanceGoal) {
      this._spawnLegendFlyby(biome.legendSlug);
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this._updatePlayer(dt);
    this._updateSpawners(dt, biome);
    this._updateRings(dt, dz);
    this._updatePickups(dt, dz);
    this._updateStorms(dt, dz);
    this._updateWildFlyers(dt, dz);
    this._updateLegendFlyby(dt, dz);
    this._updateParticlesAndFloaters(dt);

    this._emitHud(false);
  }

  _updatePlayer(dt) {
    const pl = this.player;
    if (pl.invuln > 0) pl.invuln = Math.max(0, pl.invuln - dt);
    if (pl.dashCooldown > 0) pl.dashCooldown = Math.max(0, pl.dashCooldown - dt);
    if (pl.specialTimer > 0) pl.specialTimer = Math.max(0, pl.specialTimer - dt);
    if (pl.speedBoost > 0) pl.speedBoost = Math.max(0, pl.speedBoost - 380 * dt);

    if (pl.dashTimer > 0) {
      pl.dashTimer = Math.max(0, pl.dashTimer - dt);
      pl.barrelSpin = (1 - pl.dashTimer / 0.52) * Math.PI * 2;
    } else {
      pl.barrelSpin = 0;
    }

    // For Direct Touch Drag mode, map player's current screen projection as anchor
    const playerScreenPos = {
      x: this.width * 0.5 + (pl.x / WORLD_BOUND_X) * (this.width * 0.34),
      y: this.height * 0.56 + (pl.y / WORLD_BOUND_Y) * (this.height * 0.28),
    };
    const move = this.input.sampleMovement(playerScreenPos);

    const steerSpeedX = pl.spec.speed * 0.92 * this.modifiers.agilityMult;
    const steerSpeedY = pl.spec.speed * 0.72 * this.modifiers.agilityMult;
    const accel = 9.5 * pl.spec.agility;

    pl.vx += (move.x * steerSpeedX - pl.vx) * Math.min(1, accel * dt);
    pl.vy += (move.y * steerSpeedY - pl.vy) * Math.min(1, accel * dt);

    pl.x = Math.max(-WORLD_BOUND_X, Math.min(WORLD_BOUND_X, pl.x + pl.vx * dt));
    pl.y = Math.max(-WORLD_BOUND_Y, Math.min(WORLD_BOUND_Y, pl.y + pl.vy * dt));

    const targetBank = Math.max(-0.55, Math.min(0.55, (pl.vx / Math.max(220, steerSpeedX)) * 0.48));
    const targetPitch = Math.max(-0.35, Math.min(0.35, (pl.vy / Math.max(180, steerSpeedY)) * 0.32));
    pl.bankAngle += (targetBank - pl.bankAngle) * Math.min(1, 10 * dt);
    pl.pitchAngle += (targetPitch - pl.pitchAngle) * Math.min(1, 10 * dt);

    // Wingtip slipstream ribbon points in 3D
    const wingSpan = 36;
    pl.trailL.push({ x: pl.x - Math.cos(pl.bankAngle) * wingSpan, y: pl.y - Math.sin(pl.bankAngle) * wingSpan, z: PLAYER_Z });
    pl.trailR.push({ x: pl.x + Math.cos(pl.bankAngle) * wingSpan, y: pl.y + Math.sin(pl.bankAngle) * wingSpan, z: PLAYER_Z });
    if (pl.trailL.length > 14) pl.trailL.shift();
    if (pl.trailR.length > 14) pl.trailR.shift();
    for (let i = 0; i < pl.trailL.length; i++) {
      pl.trailL[i].z -= 260 * dt;
      pl.trailR[i].z -= 260 * dt;
    }
  }

  _updateSpawners(dt, biome) {
    // Sweeping 3D Golden Ring Slaloms
    this.ringSpawnTimer -= dt;
    if (this.ringSpawnTimer <= 0) {
      this.slalomPhase += 0.72;
      const arcX = Math.sin(this.slalomPhase) * (WORLD_BOUND_X * 0.68);
      const arcY = Math.cos(this.slalomPhase * 0.7) * (WORLD_BOUND_Y * 0.56);
      const count = 3;
      for (let i = 0; i < count; i++) {
        this.rings.push({
          x: Math.max(-WORLD_BOUND_X * 0.82, Math.min(WORLD_BOUND_X * 0.82, arcX + Math.sin(this.slalomPhase + i * 0.35) * 48)),
          y: Math.max(-WORLD_BOUND_Y * 0.78, Math.min(WORLD_BOUND_Y * 0.78, arcY + Math.cos(this.slalomPhase + i * 0.35) * 32)),
          z: SPAWN_Z + i * 190,
          r: 56,
          pulse: i * 0.7,
          bonus: false,
        });
      }
      this.ringSpawnTimer = 2.05;
    }

    // Storm Cloud / Turbulence Hazards (avoid or Boost barrel-roll through!)
    this.stormSpawnTimer -= dt;
    if (this.stormSpawnTimer <= 0 && !this.legendFlyby) {
      this.storms.push({
        x: (Math.random() - 0.5) * WORLD_BOUND_X * 1.65,
        y: (Math.random() - 0.5) * WORLD_BOUND_Y * 1.5,
        z: SPAWN_Z + 120,
        r: 52 + Math.random() * 18,
        spark: Math.random() * Math.PI * 2,
      });
      this.stormSpawnTimer = Math.max(1.15, 2.35 - this.zoneIndex * 0.28);
    }

    // Wild Sky Pokémon Flybys (real Pokémon soaring in 3D!)
    this.wildSpawnTimer -= dt;
    if (this.wildSpawnTimer <= 0) {
      const slug = biome.wildPool[Math.floor(Math.random() * biome.wildPool.length)];
      const spec = this.data.enemies.find((e) => e.slug === slug) || this.data.enemies[0];
      const side = Math.random() < 0.5 ? -1 : 1;
      this.wildFlyers.push({
        spec,
        x: side * (120 + Math.random() * 190),
        y: (Math.random() - 0.5) * WORLD_BOUND_Y * 1.4,
        z: SPAWN_Z + 80,
        vx: -side * (24 + Math.random() * 36),
        r: 42,
        drafted: false,
        age: 0,
      });
      this.wildSpawnTimer = 2.6;
    }

    // Sitrus Berries & Star Pieces
    this.pickupSpawnTimer -= dt;
    if (this.pickupSpawnTimer <= 0) {
      const kind = this.player.hp < this.player.maxHp * 0.75 ? 'berry' : 'star';
      this.pickups.push({
        kind,
        x: (Math.random() - 0.5) * WORLD_BOUND_X * 1.4,
        y: (Math.random() - 0.5) * WORLD_BOUND_Y * 1.3,
        z: SPAWN_Z,
        r: 36,
        bob: Math.random() * Math.PI * 2,
      });
      this.pickupSpawnTimer = 6.2;
    }
  }

  _spawnLegendFlyby(slug) {
    this.legendSpawnedForZone = true;
    const spec = this.data.bosses.find((b) => b.slug === slug) || this.data.bosses[0];
    this.legendFlyby = {
      spec,
      x: 0,
      y: -30,
      z: SPAWN_Z + 120,
      sighted: false,
      age: 0,
    };
    this.audio.playVictory();
    this._notifyBanner(`LEGENDARY SIGHTING: ${spec.name.toUpperCase()}`, `${spec.title} • Glide close for Bonus!`);
    // Scatter a welcoming trail of golden rings behind the Legendary Pokémon
    for (let i = 0; i < 4; i++) {
      this.rings.push({
        x: Math.sin(i * 0.8) * 90,
        y: -20 + Math.cos(i * 0.8) * 35,
        z: SPAWN_Z - 140 - i * 165,
        r: 62,
        pulse: i,
        bonus: true,
      });
    }
  }

  _updateRings(dt, dz) {
    const pl = this.player;
    const magnet =
      this.modifiers.magnetRadius +
      (pl.specialTimer > 0 && (pl.spec.slug === 'charizard' || pl.spec.slug === 'pidgeot') ? 160 : 0);

    for (const ring of [...this.rings]) {
      ring.pulse += dt * 5;
      ring.z -= dz;

      if (ring.z < 520 && ring.z > PLAYER_Z - 40) {
        const distXY = Math.hypot(pl.x - ring.x, pl.y - ring.y);
        if (distXY < magnet + ring.r) {
          ring.x += (pl.x - ring.x) * Math.min(1, 4.5 * dt);
          ring.y += (pl.y - ring.y) * Math.min(1, 4.5 * dt);
        }
      }

      if (ring.z <= PLAYER_Z + 28 && ring.z >= PLAYER_Z - 48) {
        const distXY = Math.hypot(pl.x - ring.x, pl.y - ring.y);
        const captureR = ring.r + (pl.specialTimer > 0 && pl.spec.slug === 'pidgeot' ? 38 : 16);
        if (distXY <= captureR) {
          const perfect = distXY <= ring.r * 0.48;
          this.combo += 1;
          this.comboTimer = 4.6;
          this.ringsCollected += 1;
          const specialScoreMult = pl.specialTimer > 0 && pl.spec.slug === 'latios' ? 2.0 : 1.0;
          const pts = Math.round(
            computeRingScore(this.combo, perfect, ring.bonus ? 160 : 100) *
              this.modifiers.scoreMult *
              specialScoreMult
          );
          this.score += pts;
          pl.speedBoost = Math.min(260, pl.speedBoost + 75);
          pl.specialCharge = Math.min(100, pl.specialCharge + 13 * this.modifiers.specialChargeMult);
          this.audio.playRing(this.combo);
          this._spawnScreenBurst(this.width * 0.5, this.height * 0.5, '#fde047', 12);
          this._addFloater(
            this.width * 0.5 + (Math.random() - 0.5) * 60,
            this.height * 0.42,
            perfect ? `PERFECT! +${pts}` : `+${pts} (${computeComboMultiplier(this.combo)}x)`,
            '#fde047',
            perfect ? 18 : 15
          );
          const idx = this.rings.indexOf(ring);
          if (idx >= 0) this.rings.splice(idx, 1);
          continue;
        }
      }

      if (ring.z < 14) {
        const idx = this.rings.indexOf(ring);
        if (idx >= 0) this.rings.splice(idx, 1);
      }
    }
  }

  _updatePickups(dt, dz) {
    const pl = this.player;
    for (const item of [...this.pickups]) {
      item.bob += dt * 4.5;
      item.z -= dz;

      if (item.z <= PLAYER_Z + 32 && item.z >= PLAYER_Z - 42) {
        if (Math.hypot(pl.x - item.x, pl.y - item.y) <= item.r + 34) {
          if (item.kind === 'berry') {
            const heal = Math.round(pl.maxHp * 0.25);
            pl.hp = Math.min(pl.maxHp, pl.hp + heal);
            this.audio.playHeal();
            this._addFloater(this.width * 0.5, this.height * 0.44, `SITRUS +${heal}`, '#4ade80', 16);
          } else {
            const pts = Math.round(280 * computeComboMultiplier(this.combo) * this.modifiers.scoreMult);
            this.score += pts;
            pl.specialCharge = Math.min(100, pl.specialCharge + 22 * this.modifiers.specialChargeMult);
            this.audio.playRing(this.combo + 2);
            this._addFloater(this.width * 0.5, this.height * 0.44, `STAR PIECE +${pts}`, '#38bdf8', 16);
          }
          const idx = this.pickups.indexOf(item);
          if (idx >= 0) this.pickups.splice(idx, 1);
          continue;
        }
      }

      if (item.z < 14) {
        const idx = this.pickups.indexOf(item);
        if (idx >= 0) this.pickups.splice(idx, 1);
      }
    }
  }

  _updateStorms(dt, dz) {
    const pl = this.player;
    for (const s of [...this.storms]) {
      s.spark += dt * 7;
      s.z -= dz;

      if (s.z <= PLAYER_Z + 26 && s.z >= PLAYER_Z - 36) {
        const distXY = Math.hypot(pl.x - s.x, pl.y - s.y);
        if (distXY < s.r + 20) {
          if (pl.dashTimer > 0 || pl.specialTimer > 0) {
            this._addFloater(this.width * 0.5, this.height * 0.46, 'TURBULENCE DODGED!', '#38bdf8', 14);
          } else {
            this._damagePlayer(18, 'STORM TURBULENCE!');
          }
          const idx = this.storms.indexOf(s);
          if (idx >= 0) this.storms.splice(idx, 1);
          continue;
        }
      }

      if (s.z < 14) {
        const idx = this.storms.indexOf(s);
        if (idx >= 0) this.storms.splice(idx, 1);
      }
    }
  }

  _updateWildFlyers(dt, dz) {
    const pl = this.player;
    for (const w of [...this.wildFlyers]) {
      w.age += dt;
      w.z -= dz * 0.92;
      w.x += w.vx * dt;
      w.y += Math.sin(w.age * 3.2) * 35 * dt;

      if (w.z <= PLAYER_Z + 32 && w.z >= PLAYER_Z - 42) {
        const distXY = Math.hypot(pl.x - w.x, pl.y - w.y);
        if (distXY < w.r + 14) {
          if (pl.dashTimer <= 0 && pl.specialTimer <= 0) {
            this._damagePlayer(14, `BUMPED ${w.spec.name.toUpperCase()}!`);
          }
          const idx = this.wildFlyers.indexOf(w);
          if (idx >= 0) this.wildFlyers.splice(idx, 1);
          continue;
        } else if (!w.drafted && distXY < w.r + 105) {
          // Exhilarating Near-Miss Slipstream Draft bonus!
          w.drafted = true;
          this.draftsCompleted += 1;
          this.combo += 1;
          this.comboTimer = 4.4;
          const isNewSighting = !this.pokedexLogged.has(w.spec.id);
          this.pokedexLogged.add(w.spec.id);
          const pts = Math.round(computeDraftScore(this.combo, false) * this.modifiers.scoreMult);
          this.score += pts;
          pl.specialCharge = Math.min(100, pl.specialCharge + 10 * this.modifiers.specialChargeMult);
          this.audio.playRing(this.combo + 1);
          this._addFloater(this.width * 0.5, this.height * 0.38, `SLIPSTREAM DRAFT! +${pts}`, '#7dd3fc', 16);
          if (isNewSighting) {
            this.callbacks.onPokedexSighting?.(w.spec, false);
          }
        }
      }

      if (w.z < 14) {
        const idx = this.wildFlyers.indexOf(w);
        if (idx >= 0) this.wildFlyers.splice(idx, 1);
      }
    }
  }

  _updateLegendFlyby(dt, dz) {
    const lg = this.legendFlyby;
    if (!lg) return;
    lg.age += dt;
    lg.z -= dz * 0.62;
    lg.x = Math.sin(lg.age * 1.4) * 145;
    lg.y = -25 + Math.cos(lg.age * 1.8) * 55;

    if (!lg.sighted && lg.z <= PLAYER_Z + 120) {
      lg.sighted = true;
      this.pokedexLogged.add(lg.spec.id);
      const pts = Math.round(computeDraftScore(this.combo, true) * this.modifiers.scoreMult);
      this.score += pts;
      this.audio.playVictory();
      this._addFloater(
        this.width * 0.5,
        this.height * 0.32,
        `${lg.spec.name.toUpperCase()} SIGHTED! +${pts}`,
        '#fde047',
        20
      );
      this.callbacks.onPokedexSighting?.(lg.spec, true);
    }

    if (lg.z < 20) {
      const name = lg.spec.name;
      this.legendFlyby = null;
      if (this.zoneIndex >= SKY_BIOMES.length - 1) {
        this.state = 'victory';
        this.input.clearTransientInputs();
        this.callbacks.onGameEnd?.({
          victory: true,
          score: this.score,
          rings: this.ringsCollected,
          drafts: this.draftsCompleted,
          pokedexCount: this.pokedexLogged.size,
          pokedexTotal: this.data.enemies.length + this.data.bosses.length,
          zone: this.zoneIndex + 1,
          pokemon: this.player.spec,
        });
      } else {
        this.state = 'upgrade';
        this.input.clearTransientInputs();
        const choices = pickUpgradeChoices(3);
        this.callbacks.onUpgradeChoices?.(choices, name);
      }
      this._emitHud(true);
    }
  }

  _damagePlayer(amount, label) {
    const pl = this.player;
    if (pl.invuln > 0) return;

    if (pl.shield > 0) {
      pl.shield -= 1;
      pl.invuln = 1.15;
      this.audio.playHit();
      this._addFloater(this.width * 0.5, this.height * 0.45, 'WIND SHIELD BLOCK!', '#38bdf8', 16);
      this._triggerShake(6, 0.2);
      this._emitHud(true);
      return;
    }

    pl.hp = Math.max(0, pl.hp - amount);
    pl.invuln = 1.2;
    this.combo = 0;
    this.comboTimer = 0;
    this.audio.playHit();
    this._addFloater(this.width * 0.5, this.height * 0.45, label, '#f87171', 15);
    this._triggerShake(8, 0.24);

    if (pl.hp <= 0) {
      this.state = 'gameover';
      this.input.clearTransientInputs();
      this.audio.stopBgm();
      this.callbacks.onGameEnd?.({
        victory: false,
        score: this.score,
        rings: this.ringsCollected,
        drafts: this.draftsCompleted,
        pokedexCount: this.pokedexLogged.size,
        pokedexTotal: this.data.enemies.length + this.data.bosses.length,
        zone: this.zoneIndex + 1,
        pokemon: this.player.spec,
      });
    }
    this._emitHud(true);
  }

  _spawnScreenBurst(sx, sy, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 190;
      this.particles.push({
        x: sx,
        y: sy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.5 + Math.random() * 3.5,
        color,
        life: 0.4 + Math.random() * 0.25,
        maxLife: 0.65,
      });
    }
  }

  _addFloater(x, y, text, color = '#ffffff', size = 15) {
    this.floaters.push({ x, y, text, color, size, life: 0.95, maxLife: 0.95 });
  }

  _updateParticlesAndFloaters(dt) {
    for (const p of [...this.particles]) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) {
        const idx = this.particles.indexOf(p);
        if (idx >= 0) this.particles.splice(idx, 1);
      }
    }
    for (const f of [...this.floaters]) {
      f.life -= dt;
      f.y -= 42 * dt;
      if (f.life <= 0) {
        const idx = this.floaters.indexOf(f);
        if (idx >= 0) this.floaters.splice(idx, 1);
      }
    }
  }

  _triggerShake(mag, duration) {
    if (this.reducedShake) return;
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  _notifyBanner(title, subtitle) {
    this.callbacks.onBanner?.(title, subtitle);
  }

  _emitHud(force) {
    if (!force && Math.floor(this.time * 15) === this._lastHudTick) return;
    this._lastHudTick = Math.floor(this.time * 15);
    const biome = this.getBiome();
    this.callbacks.onHudUpdate?.({
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      shield: this.player.shield,
      score: this.score,
      combo: this.combo,
      comboMult: computeComboMultiplier(this.combo),
      specialCharge: Math.floor(this.player.specialCharge),
      cameraMode: this.cameraMode,
      airspeed: Math.round(this._getCurrentForwardSpeed() * 0.36),
      altitude: Math.round(1200 - this.player.y * 3.5),
      pokedexCount: this.pokedexLogged.size,
      pokedexTotal: this.data.enemies.length + this.data.bosses.length,
      zoneIndex: this.zoneIndex,
      zoneName: biome.name,
      zoneProgress: Math.min(1, this.zoneDistance / biome.distanceGoal),
    });
  }

  _getCameraState() {
    const pl = this.player;
    const b = this.camBlend; // 0 = third-person, 1 = first-person
    const camX = pl.x * (0.66 + 0.34 * b);
    const camY = pl.y * (0.66 + 0.34 * b) - 24 * (1 - b);
    const roll = -pl.bankAngle * (0.38 + 0.48 * b);
    const fov = Math.min(this.width, this.height) * (0.86 + 0.14 * b);
    return { camX, camY, roll, fov };
  }

  render() {
    const ctx = this.ctx;
    const biome = this.getBiome();
    const cam = this._getCameraState();

    ctx.save();
    if (this.shakeTime > 0 && !this.reducedShake) {
      ctx.translate(
        (Math.random() - 0.5) * this.shakeMag * 2,
        (Math.random() - 0.5) * this.shakeMag * 2
      );
    }

    // 1. Dynamic 3D Horizon (Sky + Ocean/Canyon Deck with Bank Roll & Pitch)
    this._drawHorizon(ctx, biome, cam);

    // 2. Collect & Depth-Sort All 3D Objects Back-to-Front (Painter's Algorithm)
    const drawList = [];

    for (const c of this.clouds3d) {
      drawList.push({ z: c.z, kind: 'cloud', obj: c });
    }
    if (this.state !== 'menu') {
      for (const r of this.rings) drawList.push({ z: r.z, kind: 'ring', obj: r });
      for (const p of this.pickups) drawList.push({ z: p.z, kind: 'pickup', obj: p });
      for (const s of this.storms) drawList.push({ z: s.z, kind: 'storm', obj: s });
      for (const w of this.wildFlyers) drawList.push({ z: w.z, kind: 'wild', obj: w });
      if (this.legendFlyby) drawList.push({ z: this.legendFlyby.z, kind: 'legend', obj: this.legendFlyby });
      if (this.camBlend < 0.96) {
        drawList.push({ z: PLAYER_Z, kind: 'player', obj: this.player });
      }
    }

    drawList.sort((a, b) => b.z - a.z);

    for (const item of drawList) {
      if (item.kind === 'cloud') this._drawCloud3D(ctx, item.obj, biome, cam);
      else if (item.kind === 'ring') this._drawRing3D(ctx, item.obj, cam);
      else if (item.kind === 'pickup') this._drawPickup3D(ctx, item.obj, cam);
      else if (item.kind === 'storm') this._drawStorm3D(ctx, item.obj, cam);
      else if (item.kind === 'wild') this._drawWild3D(ctx, item.obj, cam);
      else if (item.kind === 'legend') this._drawLegend3D(ctx, item.obj, cam);
      else if (item.kind === 'player') this._drawPlayerThirdPerson(ctx, cam);
    }

    // 3. Radial Speed Lines & First-Person Trainer Sky-Visor Cockpit HUD
    if (this.state === 'playing') {
      this._drawRadialWind(ctx);
      if (this.camBlend > 0.08) {
        this._drawFirstPersonCockpitHud(ctx, cam);
      }
      this._drawParticlesAndFloaters(ctx);
    }

    this._syncFirstPersonMount();
    ctx.restore();
  }

  _syncFirstPersonMount() {
    if (!this.callbacks.onFirstPersonMount) return;
    const active = this.state === 'playing' && this.camBlend > 0.04;
    if (!active) {
      this.callbacks.onFirstPersonMount({ visible: false });
      return;
    }
    const pl = this.player;
    const blend = Math.max(0, Math.min(1, this.camBlend));
    const bobY = Math.sin(this.time * 7.2) * (pl.dashTimer > 0 ? 8 : 5);
    const offsetX = -pl.bankAngle * 62;
    const offsetY = (1 - blend) * 140 + bobY + pl.pitchAngle * 34;
    const rotateDeg = (pl.bankAngle * 0.42 + pl.barrelSpin) * (180 / Math.PI);
    const scale = (pl.dashTimer > 0 ? 1.07 : pl.specialTimer > 0 ? 1.05 : 1.0) * (0.88 + 0.12 * blend);
    const invulnBlink =
      pl.invuln > 0 && pl.dashTimer <= 0 && pl.specialTimer <= 0 && Math.floor(this.time * 16) % 2 === 0;

    this.callbacks.onFirstPersonMount({
      visible: true,
      blend,
      offsetX,
      offsetY,
      rotateDeg,
      scale,
      accent: pl.spec.accent,
      shield: pl.shield > 0,
      boosting: pl.dashTimer > 0 || pl.specialTimer > 0,
      invulnBlink,
    });
  }

  _drawHorizon(ctx, biome, cam) {
    const diag = Math.hypot(this.width, this.height) + 120;
    const horizonOffsetY = -this.player.pitchAngle * 170 - (this.player.y / WORLD_BOUND_Y) * 48;

    ctx.save();
    ctx.translate(this.width * 0.5, this.height * 0.5 + horizonOffsetY);
    ctx.rotate(cam.roll);

    // Upper Sky Dome
    const skyGrad = ctx.createLinearGradient(0, -diag * 0.65, 0, 0);
    skyGrad.addColorStop(0, biome.skyTop);
    skyGrad.addColorStop(0.62, biome.skyMid);
    skyGrad.addColorStop(1, biome.skyHorizon);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-diag, -diag, diag * 2, diag + 2);

    // Stratosphere Stars
    if (this.zoneIndex >= 2) {
      for (const s of this.stars) {
        const a = 0.35 + 0.5 * Math.sin(this.time * 2.5 + s.twinkle);
        ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x * this.width * 0.6, s.y * this.height * 0.55, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Distant Sun / Moon Halo
    const sunX = this.width * 0.24;
    const sunY = -this.height * 0.24;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 150);
    sunGrad.addColorStop(0, biome.sunColor);
    sunGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 150, 0, Math.PI * 2);
    ctx.fill();

    // Lower Sea / Canyon / Cloud-Floor Plane
    const groundGrad = ctx.createLinearGradient(0, 0, 0, diag * 0.62);
    groundGrad.addColorStop(0, biome.skyHorizon);
    groundGrad.addColorStop(0.1, biome.groundTop);
    groundGrad.addColorStop(1, biome.groundBottom);
    ctx.fillStyle = groundGrad;
    ctx.fillRect(-diag, 0, diag * 2, diag);

    // Distant Horizon Island / Mountain Silhouettes for true scenic scale
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.moveTo(-diag, 4);
    for (let x = -diag; x <= diag; x += 110) {
      const ridgeH = 12 + Math.sin(x * 0.008 + this.zoneIndex * 2.1) * 14 + Math.cos(x * 0.021) * 7;
      ctx.lineTo(x, -Math.max(2, ridgeH));
    }
    ctx.lineTo(diag, 4);
    ctx.closePath();
    ctx.fill();

    // Soft Atmospheric Horizon Glow Band
    const hazeGrad = ctx.createLinearGradient(0, -44, 0, 48);
    hazeGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    hazeGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.34)');
    hazeGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(-diag, -44, diag * 2, 92);

    // Shimmering Sun Reflection Path on Ocean / Cloud Deck below
    const shimmerX = sunX * 0.72;
    const shimmerGrad = ctx.createLinearGradient(shimmerX, 4, shimmerX, this.height * 0.55);
    shimmerGrad.addColorStop(0, 'rgba(254, 240, 138, 0.32)');
    shimmerGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = shimmerGrad;
    ctx.beginPath();
    ctx.moveTo(shimmerX - 24, 4);
    ctx.lineTo(shimmerX + 24, 4);
    ctx.lineTo(shimmerX + 125, this.height * 0.56);
    ctx.lineTo(shimmerX - 125, this.height * 0.56);
    ctx.closePath();
    ctx.fill();

    // Subtle Organic Sea-Swell / Thermal Drift Bands (replaces harsh wireframe)
    const phase = (this.distance * 0.016) % 1;
    for (let i = 1; i <= 7; i++) {
      const t = (i - phase) / 7;
      const y = 8 + t * t * this.height * 0.56;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.04 + t * 0.09).toFixed(3)})`;
      ctx.lineWidth = 1 + t * 1.4;
      ctx.beginPath();
      ctx.moveTo(-diag, y);
      ctx.lineTo(diag, y);
      ctx.stroke();
    }

    ctx.restore();
  }

  _project(wx, wy, wz, cam) {
    return project3D({
      wx,
      wy,
      wz,
      camX: cam.camX,
      camY: cam.camY,
      roll: cam.roll,
      width: this.width,
      height: this.height,
      fov: cam.fov,
    });
  }

  _drawCloud3D(ctx, c, biome, cam) {
    const p = this._project(c.x, c.y, c.z, cam);
    if (!p) return;
    const rad = c.size * p.scale;
    if (rad < 3 || p.sx < -rad * 2 || p.sx > this.width + rad * 2) return;
    const fade = Math.min(1, (SPAWN_Z - c.z) / 420) * Math.min(1, (c.z - 25) / 140);
    if (fade <= 0.02) return;

    ctx.save();
    ctx.globalAlpha = fade * 0.72;
    ctx.fillStyle = biome.cloudColor;
    ctx.beginPath();
    ctx.arc(p.sx - rad * 0.55, p.sy + rad * 0.1, rad * 0.58, 0, Math.PI * 2);
    ctx.arc(p.sx, p.sy - rad * 0.12, rad * 0.74, 0, Math.PI * 2);
    ctx.arc(p.sx + rad * 0.56, p.sy + rad * 0.12, rad * 0.54, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawRing3D(ctx, r, cam) {
    const p = this._project(r.x, r.y, r.z, cam);
    if (!p) return;
    const rad = r.r * p.scale;
    if (rad < 3) return;
    const alpha = Math.min(1, (SPAWN_Z - r.z) / 350);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.sx, p.sy);
    const pulse = 1 + Math.sin(r.pulse) * 0.05;
    ctx.scale(pulse, pulse);

    const ringW = Math.max(2.5, rad * 0.14);
    ctx.lineWidth = ringW;

    // Upper half: Poké-Gold (regular) or Master-Violet (Legendary bonus ring)
    ctx.strokeStyle = r.bonus ? '#c084fc' : '#fde047';
    ctx.shadowColor = r.bonus ? '#a855f7' : '#f59e0b';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(0, 0, rad, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Lower half: Crisp Poké Ball white/ice arc
    ctx.strokeStyle = r.bonus ? '#38bdf8' : '#fffbeb';
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI);
    ctx.stroke();

    // Inner luminous rim + twin Poké Ball hinge nodes at left/right equator
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1.2, rad * 0.04);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.85, 0, Math.PI * 2);
    ctx.stroke();

    if (rad > 14) {
      for (const side of [-1, 1]) {
        ctx.fillStyle = r.bonus ? '#e879f9' : '#ef4444';
        ctx.beginPath();
        ctx.arc(side * rad, 0, Math.max(3, rad * 0.11), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, rad * 0.04);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawPickup3D(ctx, item, cam) {
    const p = this._project(item.x, item.y + Math.sin(item.bob) * 10, item.z, cam);
    if (!p) return;
    const rad = item.r * p.scale;
    if (rad < 4) return;
    ctx.save();
    ctx.translate(p.sx, p.sy);
    ctx.fillStyle = item.kind === 'berry' ? 'rgba(74, 222, 128, 0.32)' : 'rgba(56, 189, 248, 0.32)';
    ctx.beginPath();
    ctx.arc(0, 0, rad * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `${Math.max(12, Math.round(rad * 1.35))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.kind === 'berry' ? '🍋' : '⭐', 0, 1);
    ctx.restore();
  }

  _drawStorm3D(ctx, s, cam) {
    const p = this._project(s.x, s.y, s.z, cam);
    if (!p) return;
    const rad = s.r * p.scale;
    if (rad < 4) return;

    ctx.save();
    ctx.translate(p.sx, p.sy);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.88)';
    ctx.beginPath();
    ctx.arc(-rad * 0.45, 0, rad * 0.65, 0, Math.PI * 2);
    ctx.arc(0, -rad * 0.18, rad * 0.78, 0, Math.PI * 2);
    ctx.arc(rad * 0.48, 0.05 * rad, rad * 0.62, 0, Math.PI * 2);
    ctx.fill();

    // Crackling yellow lightning core
    if (Math.sin(s.spark) > 0.15) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = Math.max(1.5, rad * 0.08);
      ctx.beginPath();
      ctx.moveTo(-rad * 0.2, -rad * 0.2);
      ctx.lineTo(rad * 0.1, 0);
      ctx.lineTo(-rad * 0.1, rad * 0.12);
      ctx.lineTo(rad * 0.25, rad * 0.38);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSprite(ctx, id, size) {
    const img = this.sprites.get(id);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawWild3D(ctx, w, cam) {
    const p = this._project(w.x, w.y, w.z, cam);
    if (!p) return;
    const size = w.r * 2.5 * p.scale;
    if (size < 6) return;
    ctx.save();
    ctx.translate(p.sx, p.sy);
    if (w.vx < 0) ctx.scale(-1, 1);
    this._drawSprite(ctx, w.spec.id, size);
    ctx.restore();
  }

  _drawLegend3D(ctx, lg, cam) {
    const p = this._project(lg.x, lg.y, lg.z, cam);
    if (!p) return;
    const size = 185 * p.scale;
    if (size < 10) return;
    ctx.save();
    ctx.translate(p.sx, p.sy);
    ctx.shadowColor = lg.spec.accent;
    ctx.shadowBlur = 24;
    ctx.strokeStyle = lg.spec.accent;
    ctx.lineWidth = Math.max(2, size * 0.025);
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.56, 0, Math.PI * 2);
    ctx.stroke();
    this._drawSprite(ctx, lg.spec.id, size);
    ctx.restore();
  }

  _drawPlayerThirdPerson(ctx, cam) {
    const pl = this.player;
    const alpha = 1 - this.camBlend;
    if (alpha <= 0.03) return;

    // Wingtip slipstream ribbons
    const drawRibbon = (pts) => {
      if (pts.length < 2) return;
      ctx.save();
      ctx.strokeStyle = pl.spec.trailColor;
      ctx.lineCap = 'round';
      for (let i = 1; i < pts.length; i++) {
        const a = this._project(pts[i - 1].x, pts[i - 1].y, pts[i - 1].z, cam);
        const b = this._project(pts[i].x, pts[i].y, pts[i].z, cam);
        if (!a || !b) continue;
        ctx.globalAlpha = (i / pts.length) * 0.65 * alpha;
        ctx.lineWidth = (i / pts.length) * (pl.dashTimer > 0 ? 11 : 6);
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
      ctx.restore();
    };
    drawRibbon(pl.trailL);
    drawRibbon(pl.trailR);

    const p = this._project(pl.x, pl.y + Math.sin(this.time * 7.5) * 4, PLAYER_Z, cam);
    if (!p) return;

    ctx.save();
    ctx.globalAlpha =
      alpha * (pl.invuln > 0 && pl.dashTimer <= 0 && pl.specialTimer <= 0 && Math.floor(this.time * 16) % 2 === 0 ? 0.5 : 1);
    ctx.translate(p.sx, p.sy + 32 * (1 - this.camBlend));
    ctx.rotate(pl.bankAngle * 0.85 + pl.barrelSpin);

    const size = Math.min(138, Math.max(82, 38 * p.scale));

    if (pl.shield > 0) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.54, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.shadowColor = pl.spec.accent;
    ctx.shadowBlur = pl.dashTimer > 0 || pl.specialTimer > 0 ? 28 : 14;
    this._drawSprite(ctx, pl.spec.id, size);
    ctx.restore();
  }

  _drawRadialWind(ctx) {
    const pl = this.player;
    const intensity = pl.dashTimer > 0 || pl.specialTimer > 0 ? 0.65 : 0.18 + this.camBlend * 0.16;
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const maxR = Math.hypot(cx, cy);

    ctx.save();
    ctx.strokeStyle = pl.specialTimer > 0 ? pl.spec.accent : '#ffffff';
    ctx.lineWidth = pl.dashTimer > 0 ? 2.4 : 1.3;
    for (const st of this.windStreaks) {
      const d = ((st.dist + this.time * st.speed * (pl.dashTimer > 0 ? 2.4 : 0.9)) % 1);
      const r1 = maxR * (0.28 + d * 0.72);
      const r2 = r1 + (pl.dashTimer > 0 ? 70 : 32);
      ctx.globalAlpha = d * intensity;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(st.angle) * r1, cy + Math.sin(st.angle) * r1);
      ctx.lineTo(cx + Math.cos(st.angle) * r2, cy + Math.sin(st.angle) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawFirstPersonCockpitHud(ctx, cam) {
    const pl = this.player;
    const alpha = Math.min(1, this.camBlend) * 0.9;
    const cx = this.width * 0.5;
    const cy = this.height * 0.48;
    const accent = pl.spec.accent;

    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Twin Wingtip Slipstream Contrails streaming from the rider's Pokémon mount
    const trailAlpha = pl.dashTimer > 0 || pl.specialTimer > 0 ? 0.68 : 0.34;
    ctx.save();
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const sx = cx + side * Math.min(165, this.width * 0.22) - pl.bankAngle * 42;
      const sy = this.height * 0.86 + side * pl.bankAngle * 34;
      const ex = cx + side * Math.min(260, this.width * 0.42);
      const ey = this.height + 24;
      const grad = ctx.createLinearGradient(sx, sy, ex, ey);
      grad.addColorStop(0, pl.spec.trailColor);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = grad;
      ctx.globalAlpha = trailAlpha * alpha;
      ctx.lineWidth = pl.dashTimer > 0 ? 11 : 6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Curved Trainer Sky-Visor Reticle Ring + Artificial Horizon Pitch Ladder
    const ringR = Math.min(106, this.width * 0.25);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(cam.roll);

    // Subtle outer visor brackets (left & right arcs)
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, -0.45, 0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, ringR, Math.PI - 0.45, Math.PI + 0.45);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, -0.45, 0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, ringR, Math.PI - 0.45, Math.PI + 0.45);
    ctx.stroke();

    // Pitch ticks with crisp dark outline for contrast on bright clouds
    for (const offset of [-46, 0, 46]) {
      const half = offset === 0 ? 64 : 34;
      const gap = offset === 0 ? 22 : 14;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-half, offset);
      ctx.lineTo(-gap, offset);
      ctx.moveTo(gap, offset);
      ctx.lineTo(half, offset);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-half, offset);
      ctx.lineTo(-gap, offset);
      ctx.moveTo(gap, offset);
      ctx.lineTo(half, offset);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Center Flight Direction Chevron (Pokémon-accented with dark halo)
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy + 5);
    ctx.lineTo(cx, cy - 6);
    ctx.lineTo(cx + 14, cy + 5);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy + 5);
    ctx.lineTo(cx, cy - 6);
    ctx.lineTo(cx + 14, cy + 5);
    ctx.stroke();

    // 4. Next-Ring Sky Guidance Indicator (guides rider cleanly into upcoming Golden Rings)
    let nextRing = null;
    for (const r of this.rings) {
      if (r.z > PLAYER_Z + 20 && (!nextRing || r.z < nextRing.z)) {
        nextRing = r;
      }
    }
    if (nextRing) {
      const rp = this._project(nextRing.x, nextRing.y, nextRing.z, cam);
      if (rp) {
        const dx = rp.sx - cx;
        const dy = rp.sy - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > 34) {
          const ang = Math.atan2(dy, dx);
          const indR = ringR + 14;
          const ix = cx + Math.cos(ang) * indR;
          const iy = cy + Math.sin(ang) * indR;
          ctx.save();
          ctx.translate(ix, iy);
          ctx.rotate(ang);
          ctx.fillStyle = '#fde047';
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(9, 0);
          ctx.lineTo(-6, -6);
          ctx.lineTo(-3, 0);
          ctx.lineTo(-6, 6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else {
          // Centered on ring -> subtle golden target lock diamond
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 16);
          ctx.lineTo(cx + 16, cy);
          ctx.lineTo(cx, cy + 16);
          ctx.lineTo(cx - 16, cy);
          ctx.closePath();
          ctx.stroke();
        }
      }
    }

    // 5. High-Contrast SPD & ALT Pill Readouts
    const drawPill = (x, y, text) => {
      ctx.font = '800 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const w = ctx.measureText(text).width + 16;
      const h = 22;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.5);
    };

    const tapeOffset = Math.min(156, this.width * 0.36);
    drawPill(cx - tapeOffset, cy, `SPD ${Math.round(this._getCurrentForwardSpeed() * 0.36)} KT`);
    drawPill(cx + tapeOffset, cy, `ALT ${Math.round(1200 - pl.y * 3.5)} M`);

    ctx.restore();
  }

  _drawParticlesAndFloaters(ctx) {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const f of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.font = `800 ${f.size}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }
}
