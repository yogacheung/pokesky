/**
 * Pure domain rules, 3D perspective projection math, sky biomes,
 * non-combat flight blessings, and normalized input math for
 * PokéSky: Winged Odyssey (1st-Person & 3rd-Person Flying Edition).
 */

export const SKY_BIOMES = [
  {
    id: 'cerulean_breeze',
    name: 'Cerulean Breeze',
    subtitle: 'Sunlit Cumulus Airways',
    skyTop: '#0369a1',
    skyMid: '#38bdf8',
    skyHorizon: '#e0f2fe',
    groundTop: '#0284c7',
    groundBottom: '#0c4a6e',
    cloudColor: 'rgba(255, 255, 255, 0.88)',
    sunColor: '#fef08a',
    cruiseSpeed: 340,
    wildPool: ['zubat', 'fearow', 'murkrow'],
    legendSlug: 'articuno',
    distanceGoal: 2400,
  },
  {
    id: 'sunset_canyon',
    name: 'Sunset Canyon',
    subtitle: 'Golden-Hour Ember Thermals',
    skyTop: '#4c1d95',
    skyMid: '#ea580c',
    skyHorizon: '#fde68a',
    groundTop: '#9a3412',
    groundBottom: '#431407',
    cloudColor: 'rgba(255, 237, 213, 0.84)',
    sunColor: '#fb923c',
    cruiseSpeed: 400,
    wildPool: ['fearow', 'murkrow', 'skarmory', 'aerodactyl'],
    legendSlug: 'moltres',
    distanceGoal: 2800,
  },
  {
    id: 'thunderhead_spire',
    name: 'Thunderhead Spire',
    subtitle: 'High-Voltage Cloud Deck',
    skyTop: '#0f172a',
    skyMid: '#1e3a5f',
    skyHorizon: '#64748b',
    groundTop: '#1e293b',
    groundBottom: '#020617',
    cloudColor: 'rgba(148, 163, 184, 0.76)',
    sunColor: '#facc15',
    cruiseSpeed: 455,
    wildPool: ['murkrow', 'skarmory', 'aerodactyl', 'gyarados'],
    legendSlug: 'zapdos',
    distanceGoal: 3200,
  },
  {
    id: 'ozone_stratosphere',
    name: 'Ozone Stratosphere',
    subtitle: 'Aurora Summit of Legends',
    skyTop: '#020617',
    skyMid: '#1e1b4b',
    skyHorizon: '#0f766e',
    groundTop: '#0f172a',
    groundBottom: '#020617',
    cloudColor: 'rgba(167, 243, 208, 0.48)',
    sunColor: '#34d399',
    cruiseSpeed: 510,
    wildPool: ['skarmory', 'aerodactyl', 'gyarados'],
    legendSlug: 'lugia',
    distanceGoal: 3600,
  },
];

/**
 * Project a 3D world point (wx, wy, wz) relative to camera into 2D screen space.
 * Camera sits at (camX, camY, 0) looking down +Z with rollAngle in radians.
 */
export function project3D({
  wx,
  wy,
  wz,
  camX = 0,
  camY = 0,
  roll = 0,
  width = 960,
  height = 600,
  fov = 520,
}) {
  if (wz <= 12) return null;
  const rx = wx - camX;
  const ry = wy - camY;
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  // Rotate around camera forward axis for banking/roll feel
  const rotX = rx * cos - ry * sin;
  const rotY = rx * sin + ry * cos;

  const scale = fov / wz;
  return {
    sx: width * 0.5 + rotX * scale,
    sy: height * 0.5 + rotY * scale,
    scale,
  };
}

export function computeComboMultiplier(combo) {
  const safeCombo = Math.max(0, Math.floor(combo || 0));
  return Number(Math.min(5.0, 1 + Math.floor(safeCombo / 3) * 0.25).toFixed(2));
}

export function computeRingScore(combo, perfect = false, basePoints = 100) {
  const mult = computeComboMultiplier(combo);
  return Math.round((perfect ? basePoints * 1.5 : basePoints) * mult);
}

export function computeDraftScore(combo, isLegend = false) {
  const base = isLegend ? 450 : 180;
  return Math.round(base * computeComboMultiplier(combo));
}

export const SKY_UPGRADES = [
  {
    id: 'tailwind_wings',
    name: 'Tailwind Wings',
    icon: '💨',
    desc: '+15% Flight Agility and faster Aerial Boost recharge.',
    apply: (mods) => {
      mods.agilityMult = Math.min(1.6, mods.agilityMult + 0.15);
      mods.dashCooldownMult = Math.max(0.5, mods.dashCooldownMult - 0.15);
    },
  },
  {
    id: 'ring_magnet',
    name: 'Slipstream Magnet',
    icon: '🧲',
    desc: 'Pulls nearby Golden Sky Rings & Star Pieces toward your flight path.',
    apply: (mods) => {
      mods.magnetRadius = Math.min(260, mods.magnetRadius + 55);
    },
  },
  {
    id: 'sitrus_feast',
    name: 'Sitrus Vitality',
    icon: '🍋',
    desc: 'Restores 45% Stamina and increases Max Stamina by +20.',
    apply: (mods, player) => {
      player.maxHp += 20;
      player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * 0.45));
    },
  },
  {
    id: 'feather_shield',
    name: 'Sacred Feather Ward',
    icon: '🛡️',
    desc: 'Grants +2 Wind Shield charges that absorb storm turbulence.',
    apply: (mods, player) => {
      player.shield = Math.min(4, player.shield + 2);
    },
  },
  {
    id: 'ozone_core',
    name: 'Ozone Surge Core',
    icon: '✨',
    desc: '+35% faster Flight Special charge from rings & slipstream drafts.',
    apply: (mods) => {
      mods.specialChargeMult = Math.min(2.2, mods.specialChargeMult + 0.35);
    },
  },
  {
    id: 'golden_compass',
    name: 'Golden Compass',
    icon: '🧭',
    desc: '+25% bonus score from Sky Rings and Legendary sightings.',
    apply: (mods) => {
      mods.scoreMult = Math.min(2.0, mods.scoreMult + 0.25);
    },
  },
];

export function createDefaultModifiers() {
  return {
    agilityMult: 1.0,
    dashCooldownMult: 1.0,
    magnetRadius: 95,
    specialChargeMult: 1.0,
    scoreMult: 1.0,
  };
}

export function pickUpgradeChoices(count = 3, rng = Math.random) {
  const pool = [...SKY_UPGRADES];
  const picked = [];
  while (picked.length < count && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

/**
 * Normalize phone gyroscope/tilt orientation (DeviceOrientationEvent beta/gamma)
 * into a 2D flight steering vector { x, y } in [-1, 1] with deadzone, calibration,
 * sensitivity, and screen-orientation awareness.
 */
export function computeTiltVector({
  beta = 0,
  gamma = 0,
  baseBeta = 45,
  baseGamma = 0,
  sensitivity = 1.0,
  deadzone = 3.5,
  maxTiltDeg = 26,
  screenAngle = 0,
} = {}) {
  const dBeta = beta - baseBeta;
  const dGamma = gamma - baseGamma;

  let rawX = dGamma;
  let rawY = dBeta;
  const angle = ((screenAngle % 360) + 360) % 360;
  if (angle === 90) {
    rawX = dBeta;
    rawY = -dGamma;
  } else if (angle === 270) {
    rawX = -dBeta;
    rawY = dGamma;
  } else if (angle === 180) {
    rawX = -dGamma;
    rawY = -dBeta;
  }

  const applyDeadzone = (deg) => {
    const abs = Math.abs(deg);
    if (abs <= deadzone) return 0;
    const effectiveRange = Math.max(6, (maxTiltDeg - deadzone) / Math.max(0.35, sensitivity));
    const mag = Math.min(1, (abs - deadzone) / effectiveRange);
    return Math.sign(deg) * mag;
  };

  let x = applyDeadzone(rawX);
  let y = applyDeadzone(rawY);
  const len = Math.hypot(x, y);
  if (len > 1) {
    x /= len;
    y /= len;
  }
  return { x, y };
}

/**
 * Normalize virtual joystick displacement (dx, dy) into { x, y } in [-1, 1].
 */
export function computeJoystickVector(dx, dy, maxRadius = 48, deadzoneRatio = 0.12) {
  const dist = Math.hypot(dx, dy);
  const safeMax = Math.max(10, maxRadius);
  const dead = safeMax * deadzoneRatio;
  if (dist <= dead) return { x: 0, y: 0, magnitude: 0 };

  const clamped = Math.min(dist, safeMax);
  const norm = (clamped - dead) / (safeMax - dead);
  const nx = (dx / dist) * norm;
  const ny = (dy / dist) * norm;
  return { x: nx, y: ny, magnitude: norm };
}
