#!/usr/bin/env python3
"""Deterministically fetch and cache real Pokémon official artwork from PokeAPI sprites
and write normalized metadata to data/pokemon.json."""

import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT / "assets" / "pokemon"
DATA_FILE = ROOT / "data" / "pokemon.json"

SPRITE_URL_TMPL = (
    "https://raw.githubusercontent.com/PokeAPI/sprites/master/"
    "sprites/pokemon/other/official-artwork/{id}.png"
)

PLAYABLE_POKEMON = [
    {
        "id": 6,
        "slug": "charizard",
        "name": "Charizard",
        "types": ["Fire", "Flying"],
        "role": "Balanced Striker",
        "speed": 390,
        "agility": 0.92,
        "maxHp": 100,
        "fireRate": 0.22,
        "damage": 18,
        "shotColor": "#ff6b35",
        "accent": "#ff8c42",
        "trailColor": "rgba(255, 118, 52, 0.72)",
        "specialName": "Fire Blast",
        "specialDesc": "Unleashes an expanding ring of scorching fireballs that clears hazards and melts bosses.",
        "shotStyle": "twin_ember",
    },
    {
        "id": 18,
        "slug": "pidgeot",
        "name": "Pidgeot",
        "types": ["Normal", "Flying"],
        "role": "Mach Ace",
        "speed": 465,
        "agility": 1.0,
        "maxHp": 85,
        "fireRate": 0.16,
        "damage": 13,
        "shotColor": "#f4d35e",
        "accent": "#e9c46a",
        "trailColor": "rgba(244, 211, 94, 0.72)",
        "specialName": "Hurricane",
        "specialDesc": "Summons twin gale vortices that shred wild flocks and pull in nearby sky rings.",
        "shotStyle": "rapid_gust",
    },
    {
        "id": 149,
        "slug": "dragonite",
        "name": "Dragonite",
        "types": ["Dragon", "Flying"],
        "role": "Sky Juggernaut",
        "speed": 355,
        "agility": 0.84,
        "maxHp": 135,
        "fireRate": 0.27,
        "damage": 25,
        "shotColor": "#f4a261",
        "accent": "#ffb703",
        "trailColor": "rgba(255, 183, 3, 0.72)",
        "specialName": "Hyper Beam",
        "specialDesc": "Fires a sustained golden draconic beam straight ahead for massive piercing damage.",
        "shotStyle": "heavy_pulse",
    },
    {
        "id": 468,
        "slug": "togekiss",
        "name": "Togekiss",
        "types": ["Fairy", "Flying"],
        "role": "Serene Tactician",
        "speed": 405,
        "agility": 0.96,
        "maxHp": 105,
        "fireRate": 0.21,
        "damage": 16,
        "shotColor": "#ff75b5",
        "accent": "#ff8fab",
        "trailColor": "rgba(255, 143, 171, 0.75)",
        "specialName": "Dazzling Gleam",
        "specialDesc": "Restores 25 HP and releases homing fairy air-slashes across the entire sky.",
        "shotStyle": "homing_slash",
    },
    {
        "id": 381,
        "slug": "latios",
        "name": "Latios",
        "types": ["Dragon", "Psychic"],
        "role": "Supersonic Jet",
        "speed": 490,
        "agility": 1.0,
        "maxHp": 92,
        "fireRate": 0.17,
        "damage": 17,
        "shotColor": "#4cc9f0",
        "accent": "#38bdf8",
        "trailColor": "rgba(76, 201, 240, 0.78)",
        "specialName": "Luster Purge",
        "specialDesc": "Detonates a blinding psychic shockwave that vaporizes enemy projectiles and stuns foes.",
        "shotStyle": "prism_lance",
    },
    {
        "id": 384,
        "slug": "rayquaza",
        "name": "Rayquaza",
        "types": ["Dragon", "Flying"],
        "role": "Ozone Sovereign",
        "speed": 445,
        "agility": 0.95,
        "maxHp": 120,
        "fireRate": 0.19,
        "damage": 22,
        "shotColor": "#2ec4b6",
        "accent": "#10b981",
        "trailColor": "rgba(16, 185, 129, 0.8)",
        "specialName": "Dragon Ascent",
        "specialDesc": "Wraps Rayquaza in emerald ozone energy—invincible surge + meteoric shockwaves.",
        "shotStyle": "emerald_tri",
    },
]

ENEMY_POKEMON = [
    {
        "id": 41,
        "slug": "zubat",
        "name": "Zubat",
        "types": ["Poison", "Flying"],
        "hp": 22,
        "speed": 170,
        "score": 80,
        "radius": 24,
        "behavior": "sine",
        "shoots": False,
        "accent": "#8b5cf6",
    },
    {
        "id": 22,
        "slug": "fearow",
        "name": "Fearow",
        "types": ["Normal", "Flying"],
        "hp": 36,
        "speed": 235,
        "score": 130,
        "radius": 28,
        "behavior": "dive",
        "shoots": False,
        "accent": "#d97706",
    },
    {
        "id": 198,
        "slug": "murkrow",
        "name": "Murkrow",
        "types": ["Dark", "Flying"],
        "hp": 32,
        "speed": 165,
        "score": 120,
        "radius": 26,
        "behavior": "weave",
        "shoots": True,
        "fireInterval": 2.3,
        "accent": "#6366f1",
    },
    {
        "id": 227,
        "slug": "skarmory",
        "name": "Skarmory",
        "types": ["Steel", "Flying"],
        "hp": 62,
        "speed": 140,
        "score": 210,
        "radius": 31,
        "behavior": "strafe",
        "shoots": True,
        "fireInterval": 1.85,
        "accent": "#94a3b8",
    },
    {
        "id": 142,
        "slug": "aerodactyl",
        "name": "Aerodactyl",
        "types": ["Rock", "Flying"],
        "hp": 74,
        "speed": 255,
        "score": 260,
        "radius": 33,
        "behavior": "dive",
        "shoots": True,
        "fireInterval": 2.1,
        "accent": "#a855f7",
    },
    {
        "id": 130,
        "slug": "gyarados",
        "name": "Gyarados",
        "types": ["Water", "Flying"],
        "hp": 110,
        "speed": 115,
        "score": 350,
        "radius": 38,
        "behavior": "sweep",
        "shoots": True,
        "fireInterval": 1.6,
        "accent": "#0ea5e9",
    },
]

BOSS_POKEMON = [
    {
        "id": 144,
        "slug": "articuno",
        "name": "Articuno",
        "title": "Glacier Sovereign",
        "zone": 0,
        "types": ["Ice", "Flying"],
        "hp": 580,
        "score": 1500,
        "radius": 58,
        "accent": "#38bdf8",
        "pattern": "blizzard_fan",
    },
    {
        "id": 146,
        "slug": "moltres",
        "name": "Moltres",
        "title": "Solar Phoenix",
        "zone": 1,
        "types": ["Fire", "Flying"],
        "hp": 760,
        "score": 2200,
        "radius": 60,
        "accent": "#fb923c",
        "pattern": "ember_spiral",
    },
    {
        "id": 145,
        "slug": "zapdos",
        "name": "Zapdos",
        "title": "Thunderhead Tyrant",
        "zone": 2,
        "types": ["Electric", "Flying"],
        "hp": 940,
        "score": 3000,
        "radius": 60,
        "accent": "#facc15",
        "pattern": "thunder_burst",
    },
    {
        "id": 249,
        "slug": "lugia",
        "name": "Lugia",
        "title": "Guardian of the Skies",
        "zone": 3,
        "types": ["Psychic", "Flying"],
        "hp": 1250,
        "score": 4500,
        "radius": 68,
        "accent": "#818cf8",
        "pattern": "aeroblast_wave",
    },
]


def download_sprite(poke_id: int) -> str:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    dest = ASSETS_DIR / f"{poke_id}.png"
    rel = f"assets/pokemon/{poke_id}.png"
    if dest.exists() and dest.stat().st_size > 1000:
        return rel

    url = SPRITE_URL_TMPL.format(id=poke_id)
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "PokeSky-Asset-Fetcher/1.0"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = resp.read()
        if len(data) < 500:
            raise RuntimeError(f"Sprite {poke_id} unexpectedly small ({len(data)} bytes)")
        dest.write_bytes(data)
    return rel


def main() -> int:
    all_entries = PLAYABLE_POKEMON + ENEMY_POKEMON + BOSS_POKEMON
    seen = set()
    for entry in all_entries:
        pid = entry["id"]
        if pid not in seen:
            rel = download_sprite(pid)
            seen.add(pid)
            print(f"Cached #{pid:03d} {entry['name']:12s} -> {rel}")
        entry["sprite"] = f"assets/pokemon/{pid}.png"

    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "playable": PLAYABLE_POKEMON,
        "enemies": ENEMY_POKEMON,
        "bosses": BOSS_POKEMON,
    }
    DATA_FILE.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {DATA_FILE} ({len(seen)} unique real Pokémon sprites cached)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
