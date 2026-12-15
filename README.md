# PokéSky: Winged Odyssey

A 3D-perspective HTML5 Canvas Pokémon flying game with live **1st-Person** and **3rd-Person** camera switching, real Pokémon artwork, and zero shooting. Play on desktop with keyboard controls or on mobile with phone tilt/rotation (`DeviceOrientationEvent`) and a virtual Poké Ball joystick.

## Features

- **1st-Person & 3rd-Person Flying**: Switch anytime with `V` (desktop) or the `1ST` / `3RD` HUD button.
  - **1st-Person Rider View**: Animated 3D back-view Pokémon mount with live flapping wings, banking horizon roll, Trainer Sky-Visor HUD (`SPD` / `ALT`), and a Next-Ring golden guidance arrow.
  - **3rd-Person Chase View**: Fly behind your Pokémon with banking, barrel-roll boost spin, and wingtip slipstream ribbons.
- **6 Playable Real Pokémon Flyers**:
  - `#006` **Charizard** — *Thermal Overdrive*
  - `#018` **Pidgeot** — *Mach Slipstream*
  - `#149` **Dragonite** — *Dragon Glide*
  - `#468` **Togekiss** — *Serene Tailwind*
  - `#381` **Latios** — *Eon Soar*
  - `#384` **Rayquaza** — *Ozone Ascent*
- **4 Sky Biomes & Sky Pokédex**:
  - Soar through **Cerulean Breeze**, **Sunset Canyon**, **Thunderhead Spire**, and **Ozone Stratosphere**.
  - Weave through Poké-Gold sky rings, dodge or Boost barrel-roll past storm clouds, slipstream-draft wild flyers (`Zubat`, `Fearow`, `Murkrow`, `Skarmory`, `Aerodactyl`, `Gyarados`), and log Legendary sightings (`Articuno`, `Moltres`, `Zapdos`, `Lugia`) into your Sky Pokédex (`0/10`).
- **Desktop & Mobile Controls**:
  - **Keyboard**: `WASD` / `Arrow Keys` steer • `V` / `C` switch 1st/3rd view • `Space` / `Shift` Boost & Barrel Roll • `E` / `K` / `Enter` Flight Special • `P` / `Esc` Pause & Settings.
  - **Phone Tilt / Rotation**: `DeviceOrientationEvent` with iOS 13+ permission prompt, neutral-angle recentering (`🎯`), sensitivity slider, and portrait/landscape axis mapping.
  - **Virtual Pad & Touch Drag**: Multi-touch Poké Ball virtual thumbstick + `BOOST` / `SPECIAL` buttons, or one-finger direct touch drag.

## Run Locally

All Pokémon artwork and back-view sprites are cached locally under `assets/pokemon/`, so no build step or runtime API calls are needed.

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000` in your browser.

> **Mobile Tilt on iOS**: Safari requires HTTPS for `DeviceOrientationEvent.requestPermission()`. Deploy via GitHub Pages (Settings → Pages → Deploy from `main`) to play with motion tilt controls on an iPhone.

## Tests & Asset Refresh

```bash
# Run syntax checks and unit + local asset tests
node --check js/rules.js js/audio.js js/controls.js js/engine.js js/main.js
node tests/rules.test.mjs

# Re-fetch cached Pokémon artwork (optional)
python3 scripts/fetch_pokemon_assets.py
```

## Project Structure

```text
├── index.html                   # App shell, HUD, Pokédex overlays, mobile controls
├── css/style.css                # Responsive desktop/mobile UI & Pokédex theme
├── js/
│   ├── engine.js                # 60 FPS 3D-perspective Canvas sky engine
│   ├── controls.js              # Keyboard, phone tilt, virtual joystick & touch drag
│   ├── rules.js                 # 3D projection, biomes, scoring, upgrades, input math
│   ├── audio.js                 # Procedural Web Audio API SFX & sky synth BGM
│   └── main.js                  # Bootstrap, HUD sync, Sky Pokédex toast & save state
├── data/pokemon.json            # Normalized Pokémon metadata & sprite paths
├── assets/pokemon/              # Cached official artwork PNGs + back-view GIFs
├── design/
│   ├── game_bible.json          # Structured Game Design Bible & task tracker
│   └── game_bible.html          # Interactive zero-CDN Game Design Bible dashboard
├── scripts/fetch_pokemon_assets.py
└── tests/rules.test.mjs
```

## Credits

Pokémon character names and sprites are sourced from [PokeAPI/sprites](https://github.com/PokeAPI/sprites) and are the property of Nintendo / Creatures Inc. / GAME FREAK inc. This is a non-commercial fan project.
