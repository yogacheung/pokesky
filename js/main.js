/**
 * Application bootstrap, asset preloader, DOM HUD, and settings synchronization
 * for PokéSky: Winged Odyssey.
 */

import { SkyAudio } from './audio.js';
import { InputController } from './controls.js';
import { PokeSkyEngine } from './engine.js';

const STORAGE_KEY = 'pokesky_save_v1';

function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw
      ? JSON.parse(raw)
      : { bestScore: 0, selectedSlug: 'charizard', controlMode: 'auto', cameraMode: 'third' };
  } catch {
    return { bestScore: 0, selectedSlug: 'charizard', controlMode: 'auto', cameraMode: 'third' };
  }
}

function writeSave(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

async function loadPokemonData() {
  const res = await fetch('data/pokemon.json');
  if (!res.ok) throw new Error(`Failed to load data/pokemon.json (${res.status})`);
  return res.json();
}

function preloadSprites(data) {
  const sprites = new Map();
  const all = [...data.playable, ...data.enemies, ...data.bosses];
  for (const entry of all) {
    if (sprites.has(entry.id)) continue;
    const img = new Image();
    img.src = entry.sprite;
    sprites.set(entry.id, img);
  }
  return sprites;
}

async function init() {
  const data = await loadPokemonData();
  const sprites = preloadSprites(data);
  const save = loadSave();

  // DOM references
  const canvas = document.getElementById('sky-canvas');
  const fpMountLayer = document.getElementById('fp-mount-layer');
  const fpMountImg = document.getElementById('fp-mount-img');
  const hud = document.getElementById('hud');
  const hudPokeImg = document.getElementById('hud-poke-img');
  const hudPokeName = document.getElementById('hud-poke-name');
  const hudShieldPill = document.getElementById('hud-shield-pill');
  const hudHpFill = document.getElementById('hud-hp-fill');
  const hudScoreVal = document.getElementById('hud-score-val');
  const hudComboBadge = document.getElementById('hud-combo-badge');
  const hudDexBadge = document.getElementById('hud-dex-badge');
  const hudZoneName = document.getElementById('hud-zone-name');
  const hudZoneFill = document.getElementById('hud-zone-fill');
  const hudSpecialPill = document.getElementById('hud-special-pill');
  const hudSpecialLabel = document.getElementById('hud-special-label');
  const hudSpFill = document.getElementById('hud-sp-fill');

  const skyBanner = document.getElementById('sky-banner');
  const bannerTitle = document.getElementById('banner-title');
  const bannerSub = document.getElementById('banner-sub');

  const pokedexToast = document.getElementById('pokedex-toast');
  const pokedexToastImg = document.getElementById('pokedex-toast-img');
  const pokedexToastTag = document.getElementById('pokedex-toast-tag');
  const pokedexToastName = document.getElementById('pokedex-toast-name');

  const mobileControls = document.getElementById('mobile-controls');
  const joystickZone = document.getElementById('joystick-zone');
  const joystickKnob = document.getElementById('joystick-knob');
  const touchDashBtn = document.getElementById('touch-dash-btn');
  const touchSpecialBtn = document.getElementById('touch-special-btn');

  const menuScreen = document.getElementById('menu-screen');
  const rosterGrid = document.getElementById('roster-grid');
  const selectedSummary = document.getElementById('selected-summary');
  const bestScoreBadge = document.getElementById('best-score-badge');
  const menuCameraMode = document.getElementById('menu-camera-mode');
  const menuControlMode = document.getElementById('menu-control-mode');
  const tiltFeedback = document.getElementById('tilt-feedback');

  const upgradeScreen = document.getElementById('upgrade-screen');
  const upgradeTitle = document.getElementById('upgrade-title');
  const upgradeGrid = document.getElementById('upgrade-grid');

  const pauseScreen = document.getElementById('pause-screen');
  const selectCameraMode = document.getElementById('select-camera-mode');
  const selectControlMode = document.getElementById('select-control-mode');
  const rangeTiltSens = document.getElementById('range-tilt-sens');
  const tiltSensVal = document.getElementById('tilt-sens-val');
  const chkReducedShake = document.getElementById('chk-reduced-shake');

  const endScreen = document.getElementById('end-screen');
  const endPokeImg = document.getElementById('end-poke-img');
  const endEyebrow = document.getElementById('end-eyebrow');
  const endTitle = document.getElementById('end-title');
  const endScore = document.getElementById('end-score');
  const endRings = document.getElementById('end-rings');
  const endDex = document.getElementById('end-dex');
  const endZone = document.getElementById('end-zone');

  const btnLaunch = document.getElementById('btn-launch');
  const btnCamToggle = document.getElementById('btn-cam-toggle');
  const btnMute = document.getElementById('btn-mute');
  const btnPause = document.getElementById('btn-pause');
  const btnCalibrateHud = document.getElementById('btn-calibrate-hud');
  const btnCalibrateModal = document.getElementById('btn-calibrate-modal');
  const btnResume = document.getElementById('btn-resume');
  const btnQuit = document.getElementById('btn-quit');
  const btnRetry = document.getElementById('btn-retry');
  const btnMenu = document.getElementById('btn-menu');

  const audio = new SkyAudio();
  let bannerTimer = null;
  let dexToastTimer = null;
  let engine = null;

  function showBanner(title, subtitle) {
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTitle.textContent = title;
    bannerSub.textContent = subtitle || '';
    skyBanner.classList.remove('hidden');
    bannerTimer = setTimeout(() => {
      skyBanner.classList.add('hidden');
    }, 2400);
  }

  function showPokedexToast(spec, isLegend) {
    if (dexToastTimer) clearTimeout(dexToastTimer);
    pokedexToastImg.src = spec.sprite;
    pokedexToastTag.textContent = isLegend ? '★ LEGENDARY LOGGED' : 'SKY POKÉDEX LOGGED';
    pokedexToastName.textContent = `#${String(spec.id).padStart(3, '0')} ${spec.name}`;
    pokedexToast.classList.remove('hidden');
    dexToastTimer = setTimeout(() => {
      pokedexToast.classList.add('hidden');
    }, 2600);
  }

  function hideTransientOverlays() {
    if (bannerTimer) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }
    if (dexToastTimer) {
      clearTimeout(dexToastTimer);
      dexToastTimer = null;
    }
    skyBanner.classList.add('hidden');
    pokedexToast.classList.add('hidden');
  }

  const input = new InputController({
    canvas,
    joystickZone,
    joystickKnob,
    dashBtn: touchDashBtn,
    specialBtn: touchSpecialBtn,
    onDash: () => engine?.triggerDash(),
    onSpecial: () => engine?.triggerSpecial(),
    onToggleCamera: () => {
      if (!engine) return;
      const next = engine.toggleCameraMode();
      save.cameraMode = next;
      writeSave(save);
      syncCameraUi(next);
    },
    onPause: () => {
      if (!engine) return;
      if (engine.state === 'playing') engine.pause();
      else if (engine.state === 'paused') engine.resume();
    },
    onStatusChange: () => syncControlUi(),
  });

  engine = new PokeSkyEngine({
    canvas,
    data,
    sprites,
    audio,
    input,
    callbacks: {
      onBanner: (t, s) => showBanner(t, s),
      onPokedexSighting: (spec, isLegend) => showPokedexToast(spec, isLegend),
      onFirstPersonMount: (m) => {
        if (!m.visible) {
          fpMountLayer.classList.add('hidden');
          return;
        }
        fpMountLayer.classList.remove('hidden');
        fpMountLayer.style.opacity = String(m.blend.toFixed(3));
        fpMountImg.style.opacity = m.invulnBlink ? '0.52' : '1';
        fpMountImg.style.transform = `translate3d(calc(-50% + ${m.offsetX.toFixed(1)}px), ${m.offsetY.toFixed(1)}px, 0) rotate(${m.rotateDeg.toFixed(1)}deg) scale(${m.scale.toFixed(3)})`;
        const glowSize = m.boosting ? 28 : 14;
        const shieldRim = m.shield ? ' drop-shadow(0 0 8px rgba(56, 189, 248, 0.72))' : '';
        fpMountImg.style.filter = `drop-shadow(0 0 ${glowSize}px ${m.accent})${shieldRim}`;
      },
      onHudUpdate: (h) => {
        const hpPct = Math.max(0, Math.min(100, (h.hp / Math.max(1, h.maxHp)) * 100));
        hudHpFill.style.width = `${hpPct.toFixed(1)}%`;
        hudShieldPill.textContent = `🛡️ ${h.shield}`;
        hudScoreVal.textContent = h.score.toLocaleString();
        hudDexBadge.textContent = `📖 ${h.pokedexCount}/${h.pokedexTotal}`;
        if (h.combo >= 2) {
          hudComboBadge.textContent = `${h.comboMult}x`;
          hudComboBadge.classList.remove('hidden');
        } else {
          hudComboBadge.classList.add('hidden');
        }
        hudZoneName.textContent = `Zone ${h.zoneIndex + 1}: ${h.zoneName}`;
        hudZoneFill.style.width = `${Math.round(h.zoneProgress * 100)}%`;

        hudSpFill.style.width = `${h.specialCharge}%`;
        const spReady = h.specialCharge >= 100;
        hudSpecialPill.classList.toggle('ready', spReady);
        touchSpecialBtn.classList.toggle('ready', spReady);
      },
      onCameraChange: (mode) => syncCameraUi(mode),
      onStateChange: (st) => {
        pauseScreen.classList.toggle('hidden', st !== 'paused');
        upgradeScreen.classList.toggle('hidden', st !== 'upgrade');
        if (st === 'menu') {
          hideTransientOverlays();
          hud.classList.add('hidden');
          mobileControls.classList.add('hidden');
          endScreen.classList.add('hidden');
          menuScreen.classList.remove('hidden');
        }
        syncControlUi();
      },
      onUpgradeChoices: (choices, legendName) => {
        hideTransientOverlays();
        upgradeTitle.textContent = `${legendName} Encountered! Pick a Sky Blessing`;
        upgradeGrid.innerHTML = '';
        for (const up of choices) {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'upgrade-card';
          card.innerHTML = `
            <div class="upgrade-icon">${up.icon}</div>
            <h3>${up.name}</h3>
            <p>${up.desc}</p>
          `;
          card.addEventListener('click', (e) => {
            e.currentTarget.blur();
            upgradeScreen.classList.add('hidden');
            engine.applyUpgrade(up);
          });
          upgradeGrid.appendChild(card);
        }
        upgradeScreen.classList.remove('hidden');
      },
      onGameEnd: (summary) => {
        hideTransientOverlays();
        mobileControls.classList.add('hidden');
        if (summary.score > save.bestScore) {
          save.bestScore = summary.score;
          writeSave(save);
          bestScoreBadge.textContent = `Best: ${save.bestScore.toLocaleString()}`;
        }
        endPokeImg.src = summary.pokemon.sprite;
        endEyebrow.textContent = summary.victory ? 'LEGENDARY VICTORY' : 'OUT OF STAMINA';
        endTitle.textContent = summary.victory
          ? `${summary.pokemon.name} Conquered the Skies!`
          : `${summary.pokemon.name} Glided Down`;
        endScore.textContent = summary.score.toLocaleString();
        endRings.textContent = String(summary.rings);
        endDex.textContent = `${summary.pokedexCount ?? 0} / ${summary.pokedexTotal ?? 10}`;
        endZone.textContent = `${summary.zone} / 4`;
        endScreen.classList.remove('hidden');
      },
    },
  });

  // Auto-pause when tab becomes hidden
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && engine.state === 'playing') {
      engine.pause();
    }
  });

  // Render playable Pokémon Roster
  let selectedSlug =
    data.playable.some((p) => p.slug === save.selectedSlug) ? save.selectedSlug : data.playable[0].slug;

  function renderRoster() {
    rosterGrid.innerHTML = '';
    for (const p of data.playable) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `poke-card${p.slug === selectedSlug ? ' selected' : ''}`;
      card.dataset.slug = p.slug;
      card.innerHTML = `
        <img src="${p.sprite}" alt="${p.name}" />
        <div class="poke-meta">
          <span class="poke-num">#${String(p.id).padStart(3, '0')}</span>
          <h3>${p.name}</h3>
          <div class="poke-role">${p.role}</div>
          <div class="type-row">
            ${p.types.map((t) => `<span class="type-chip type-${t.toLowerCase()}">${t}</span>`).join('')}
          </div>
        </div>
      `;
      card.addEventListener('click', (e) => {
        e.currentTarget.blur();
        selectedSlug = p.slug;
        save.selectedSlug = selectedSlug;
        writeSave(save);
        engine.setSelectedPokemon(selectedSlug);
        renderRoster();
      });
      rosterGrid.appendChild(card);
    }

    const active = data.playable.find((p) => p.slug === selectedSlug) || data.playable[0];
    const hpPct = Math.round((active.maxHp / 140) * 100);
    const spdPct = Math.round((active.speed / 500) * 100);
    selectedSummary.innerHTML = `
      <div>
        <strong>#${String(active.id).padStart(3, '0')} ${active.name}</strong> •
        Special: <strong style="color:#fde047">${active.specialName}</strong> — ${active.specialDesc}
      </div>
      <div class="poke-stat-mini">
        <span class="mini-stat">HP ${active.maxHp}<span class="mini-bar"><span class="mini-bar-fill" style="width:${hpPct}%"></span></span></span>
        <span class="mini-stat">SPD ${active.speed}<span class="mini-bar"><span class="mini-bar-fill" style="width:${spdPct}%"></span></span></span>
      </div>
    `;
  }

  async function applyControlMode(mode) {
    if (mode === 'tilt') {
      const res = await input.enableTilt();
      tiltFeedback.textContent = res.reason;
      tiltFeedback.classList.remove('hidden');
      if (!res.ok) {
        input.setMode('virtual');
        save.controlMode = 'virtual';
      } else {
        save.controlMode = 'tilt';
      }
    } else {
      input.disableTilt();
      input.setMode(mode);
      tiltFeedback.classList.add('hidden');
      save.controlMode = mode;
    }
    writeSave(save);
    syncControlUi();
  }

  function syncControlUi() {
    const status = input.getStatus();
    for (const btn of menuControlMode.querySelectorAll('.seg-btn')) {
      btn.classList.toggle('active', btn.dataset.mode === status.mode);
    }
    selectControlMode.value = status.mode;

    const showVirtualPad =
      engine.state === 'playing' &&
      (status.effectiveMode === 'virtual' || status.effectiveMode === 'tilt' || status.effectiveMode === 'touch');
    mobileControls.classList.toggle('hidden', !showVirtualPad);
    // Only show left joystick in Virtual Pad mode (Dash/Special buttons stay handy in Tilt & Drag too!)
    joystickZone.style.visibility = status.effectiveMode === 'virtual' ? 'visible' : 'hidden';
    btnCalibrateHud.classList.toggle('hidden', status.effectiveMode !== 'tilt');
  }

  function startSelectedFlight() {
    const active = data.playable.find((p) => p.slug === selectedSlug) || data.playable[0];
    hudPokeImg.src = active.sprite;
    fpMountImg.src = active.backSprite || active.sprite;
    hudPokeName.textContent = active.name;
    hudSpecialLabel.textContent = active.specialName;
    menuScreen.classList.add('hidden');
    endScreen.classList.add('hidden');
    pauseScreen.classList.add('hidden');
    upgradeScreen.classList.add('hidden');
    hud.classList.remove('hidden');
    engine.startRun(active.slug);
    syncControlUi();
  }

  function syncCameraUi(mode) {
    const m = mode === 'first' ? 'first' : 'third';
    btnCamToggle.textContent = m === 'first' ? '1ST' : '3RD';
    selectCameraMode.value = m;
    for (const btn of menuCameraMode.querySelectorAll('.seg-btn')) {
      btn.classList.toggle('active', btn.dataset.cam === m);
    }
  }

  // Wire UI Events (with blur() hygiene on HUD buttons)
  menuCameraMode.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    btn.blur();
    const cam = btn.dataset.cam;
    engine.setCameraMode(cam);
    save.cameraMode = cam;
    writeSave(save);
    syncCameraUi(cam);
  });

  selectCameraMode.addEventListener('change', (e) => {
    e.currentTarget.blur();
    const cam = e.target.value;
    engine.setCameraMode(cam);
    save.cameraMode = cam;
    writeSave(save);
    syncCameraUi(cam);
  });

  btnCamToggle.addEventListener('click', (e) => {
    e.currentTarget.blur();
    const next = engine.toggleCameraMode();
    save.cameraMode = next;
    writeSave(save);
    syncCameraUi(next);
  });

  menuControlMode.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    btn.blur();
    applyControlMode(btn.dataset.mode);
  });

  selectControlMode.addEventListener('change', (e) => {
    e.currentTarget.blur();
    applyControlMode(e.target.value);
  });

  rangeTiltSens.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    tiltSensVal.textContent = val.toFixed(2);
    input.setTiltSensitivity(val);
  });

  chkReducedShake.addEventListener('change', (e) => {
    engine.setReducedShake(e.target.checked);
  });

  btnLaunch.addEventListener('click', (e) => {
    e.currentTarget.blur();
    startSelectedFlight();
  });

  btnMute.addEventListener('click', (e) => {
    e.currentTarget.blur();
    const nextMuted = !audio.muted;
    audio.setMuted(nextMuted);
    btnMute.textContent = nextMuted ? '🔇' : '🔊';
    if (!nextMuted && engine.state === 'playing') {
      audio.unlock();
      audio.startBgm();
    }
  });

  btnPause.addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (engine.state === 'playing') engine.pause();
    else if (engine.state === 'paused') engine.resume();
  });

  hudSpecialPill.addEventListener('click', (e) => {
    e.currentTarget.blur();
    engine.triggerSpecial();
  });

  const handleCalibrate = (e) => {
    e.currentTarget.blur();
    input.calibrateTilt();
    showBanner('Tilt Recentered', 'Current phone angle set as neutral flight position');
  };
  btnCalibrateHud.addEventListener('click', handleCalibrate);
  btnCalibrateModal.addEventListener('click', handleCalibrate);

  btnResume.addEventListener('click', (e) => {
    e.currentTarget.blur();
    engine.resume();
  });

  btnQuit.addEventListener('click', (e) => {
    e.currentTarget.blur();
    engine.returnToMenu();
  });

  btnRetry.addEventListener('click', (e) => {
    e.currentTarget.blur();
    startSelectedFlight();
  });

  btnMenu.addEventListener('click', (e) => {
    e.currentTarget.blur();
    engine.returnToMenu();
  });

  // Initial render
  bestScoreBadge.textContent = `Best: ${(save.bestScore || 0).toLocaleString()}`;
  engine.setSelectedPokemon(selectedSlug);
  engine.setCameraMode(save.cameraMode || 'third');
  syncCameraUi(save.cameraMode || 'third');
  if (save.controlMode && save.controlMode !== 'tilt') {
    input.setMode(save.controlMode);
  }
  renderRoster();
  syncControlUi();
  engine.startLoop();

  // Expose debug handle for automated verification
  window.__POKESKY__ = { engine, input, audio };
}

init().catch((err) => {
  console.error('PokéSky failed to initialize:', err);
});
