<div align="center">

# 🎵 KumaFlow

**A modern desktop player for Navidrome / Subsonic with a smart My Wave, Vibe Similarity, Library Sync and an optional brain**

[🇷🇺 Русский](README.md) · [🇬🇧 English](README.en.md)

[![Release](https://img.shields.io/github/v/release/mrSaT13/kumaflow)](https://github.com/mrSaT13/kumaflow/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/mrSaT13/kumaflow/total)](https://github.com/mrSaT13/kumaflow/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue)](https://github.com/mrSaT13/kumaflow/releases/latest)
[![License](https://img.shields.io/github/license/mrSaT13/kumaflow)](LICENSE.txt)
![Electron](https://img.shields.io/badge/Electron-40-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Version](https://img.shields.io/badge/version-1.14.8-blue)

</div>

> A heavily reworked fork of [Aonsoku](https://github.com/victoralvesf/aonsoku) — with a new My Wave, a reworked Library, pinned artists, Remote Control, Library Sync and brain integration.

---

## 🧩 The KumaFlow ecosystem

| Repository | What it is | Link |
|---|---|---|
| 🎵 **KumaFlow Player** | This repository — desktop player (Windows · macOS · Linux) plus a web mode. Local ML, Vibe Similarity, Smart Auto-DJ, audiobooks, Remote Control | [github.com/mrSaT13/kumaflow](https://github.com/mrSaT13/kumaflow) |
| 🧠 **KumaFlow Brain** | Optional server brain: sonic analysis (librosa), CLAP semantic search, per-user My Wave, recall/ranker/warm behind switches, daily playlists, lyrics, backups | [github.com/mrSaT13/kumaflow-brain](https://github.com/mrSaT13/kumaflow-brain) |
| 📱 **KumaFlow Mobile** | Flutter mobile client (Android · Windows · Linux): Subsonic/Navidrome, offline cache, My Wave, lyrics, Chromecast/DLNA. Separate repository and releases | [github.com/mrSaT13/KumaFlow_mobile](https://github.com/mrSaT13/KumaFlow_mobile) |

**How it works together:**

```
Navidrome :4533 (music)
   ├─→ KumaFlow Player (this repo) — plays, displays, controls
   └─→ KumaFlow Brain :8000 (optional) — analyses, recommends, drives the wave
            ↑ the player sends events/likes/subscriptions, fetches the wave, daily mix, new releases, handoff
```

Without the brain the player runs entirely on local ML. With the brain, My Wave gets smarter (CLAP + skip risk + UCB bandit), queues are shared between devices, and KumaFlow Mix and new-release notifications for subscribed artists appear.

---

## 🆕 What's new

> Full list — in [CHANGES.md](./CHANGES.md) and on the [releases page](https://github.com/mrSaT13/kumaflow/releases).

- 🌊 **KumaWave V3** — a live WebGL shader: palette follows the cover, breathing with the music, cycling shapes, beat-driven rays; V1/V2 remain as calmer options (1.13.0)
- 🔔 **Library Sync** — artist subscriptions go to the brain, "New releases" appear as a toast and a home card, and the tracks are downloaded into the offline cache on demand (1.14.0)
- 🎛 **Remote Control** — automatic firewall rule for the player exe plus a UAC fallback when admin rights are required: the remote stays visible on guest and work networks (1.14.1)
- 🧠 **Brain section** — connection status, last-wave diagnostics (accepted pills, rebuild reason), profile version migration (1.14.2–1.14.4)
- 🧪 **Wave and brain** — empty pills are sent explicitly, requests pause on `429`, only one wave is in flight, a banned artist is removed from the live queue immediately (1.14.5–1.14.7)
- ⏭ **"Apply after current track"** — new pills take effect after the current track ends naturally (1.14.8)

---

## ✨ Features

### 🌊 My Wave and recommendations

- **Two sources:** 🧠 Brain (when connected and selected) → local ML as a fallback. Switch: Settings → Brain → `brain / local` mode
- **Wave pills (presets):** activity, character, mood, language. The catalog and shared settings come from the brain (`/api/wave/options`, `/api/wave/settings`); a manual choice always wins over the automatic one
- **"Apply after current track":** pills are saved immediately but take effect after the current track ends naturally
- **Handoff between devices:** live queue + `position_sec` (details in [Synchronization between devices](#-synchronization-between-devices))
- **KumaWave V1 / V2 / V3:** a static blob, SVG genre effects and a live WebGL shader (plasma, cycling shapes, rays). Switch: Settings → Appearance
- **Vibe Similarity (local):** analyses recent tracks → average "vibe" (BPM, energy, danceability, valence) → similar tracks + ban filter + smooth transitions
- **Smart Auto-DJ 2.0:** time-of-day context, vibe filtering, no-repeat history, ban list
- **Dislikes:** a disliked track is excluded from the wave, while banning an artist applies everywhere — radio, recommendations, Auto-DJ and the live queue
- **Seed reset** also clears the seed on the server (`DELETE /api/wave/seed`), so "In the style of …" no longer sticks
- **HTTP 429:** a shared gate — `Retry-After` or exponential backoff; wave requests are serialized and redundant recomputations never reach the server

### 🔄 Synchronization between devices

- One account — one session: start a wave on a PC and continue on a phone from the same second, and the other way around
- Every device publishes its live slot (`POST /api/wave/publish`): queue, current track, `position_sec`, pause state, `is_wave`, playlist name, pills and radio seed. Publishing happens on play/pause/seek/track change with a 5-second throttle
- **"Continue from …"** on the wave card hover: the player polls `/api/me/devices` every 30 seconds, hides its own slot and shows what other devices are playing
- Resuming restores the track, position, queue tail, playlist name, `is_wave`, pills and seed — the wave stays a wave instead of turning into "My collection"
- A position shorter than 5 seconds is not applied; expired slots (10-minute TTL) are not offered
- Device names are set in the brain web UI and shown in the selector; without the brain there is no sync

### 📚 Library and collection

- Artists / tracks / albums, radio stations, local files, "For you"
- Favorites, favorite artists/albums, playlists with an "All playlists" entry
- Artist page: bio (Wikipedia / MusicBrainz), discography, similar artists, artist radio
- **Artist subscriptions** and **"New releases"** — a home card and a dedicated feed; with the brain, releases are grouped by album
- Ban list: a banned artist plays nowhere — radio, recommendations, Auto-DJ, live queue

### 🔔 Library Sync (with the brain)

- Subscriptions and unsubscriptions sync to the brain (`POST/DELETE /api/library-sync/subscriptions`)
- The brain pushes new-release events (`kind=discovery`, exact Navidrome IDs in `meta.tracks`); the player shows a toast with the track count
- New-release checks: the first pass a minute after startup, then every 15 minutes; seen entries are never duplicated
- New releases can be downloaded into the offline cache on demand — by exact ID, never by guessing titles

### 📖 Audiobooks (Audiobookshelf)

- Book library: "All / Reading / Finished" filters, progress on the card
- Book page: chapters with durations, "Continue" with percentage, "From the last chapter"
- Progress is saved every 30 seconds. Books are excluded from ML recommendations

### 🎛 Remote Control

- A control page for phone/browser: large cover, queue drawer, PWA
- 4–12 digit PIN (Settings → Remote Control); the WebSocket is protected by the PIN too
- IP selection across all interfaces (including VPN/Tailscale), manual input, remembered choice
- **Automatic firewall rule** for the player exe: the remote is visible on guest and work networks, not only at home. When Windows requires administrator rights, a UAC fallback explains what is needed
- QR code and link survive a restart

### 🎨 Appearance

- **50 themes** (light, dark, colourful), quick light/dark switches, glass panels with adjustable blur and opacity
- Progress-bar customization, responsive layout for 4K / ultrawide / laptops
- Configurable home page (drag-and-drop sections), configurable sidebar
- Discord RPC, player hotkeys and media keys via MediaSession, settings export/import as JSON

### 🌐 Integrations

- **Navidrome / Subsonic / OpenSubsonic** — the primary music source
- **KumaFlow Brain** — optional (see below)
- **Last.fm** — scrobbling, charts, similar artists, favorites import
- **ListenBrainz** — listens
- **Fanart.tv / Apple Music / Discogs / Wikipedia** — photos, banners, bios

---

## 🧠 Connecting the brain (optional)

Brain: **[github.com/mrSaT13/kumaflow-brain](https://github.com/mrSaT13/kumaflow-brain)** — a Docker stack (`backend :8000`, `web :3000`, Postgres, Redis, workers). The player only needs `backend :8000` and a token.

1. Bring the brain up following its README (5 minutes: `docker compose pull && docker compose up -d`)
2. In the player: Settings → **Brain** → enable → `Base URL` (e.g. `http://192.168.1.10:8000`) → `Token` (= `BRAIN_API_TOKEN` from the server) → Save
3. `user_id` is created automatically on startup (no need to press "Sync") — check the "connected" status in the same settings
4. Wave source: `brain` (default) or `local` for comparison

What it adds:

- smart wave (`POST /api/wave/continue`), shared pills and wave settings, live queue;
- taste sync: likes and events are sent in the background about once a minute, the first pass takes ~20 seconds;
- "KumaFlow Mix" from the brain's daily playlist, seeds from a track or artist;
- subscriptions and "New releases" (Library Sync);
- handoff: pause here → "Continue from …" on another device;
- **last-wave diagnostics** in the Brain section: which pills the server accepted, which keys changed, and why the queue was rebuilt.

The brain's heavy features (**recall**, **ranker**, **warm batches**) are enabled only in its web UI and are off by default. The client needs no update: once enabled, it simply receives a better wave. While the switches are off, the wave behaves exactly as before.

Without the brain none of the above is active — the player runs on local ML.

---

## 🚀 Installation

Download the build for your OS from the [**Releases (latest)**](https://github.com/mrSaT13/kumaflow/releases/latest) page. Update check: Settings → About → "Check for updates".

Windows releases are built in GitHub Actions from a `v*` tag (x64 and arm64); the tag version must match `package.json`.

### Windows (x64 / arm64)

`KumaFlow-v1.14.8-win-x64.exe` (NSIS) — an installer with folder selection, desktop shortcut and auto-update.

### macOS (x64 / arm64)

`.dmg` → drag into Applications.

### Linux

```bash
# Debian/Ubuntu — the file name follows the version template:
sudo dpkg -i KumaFlow-v1.14.8-linux-x64.deb

# AppImage
chmod +x KumaFlow-v1.14.8-linux-x64.AppImage
./KumaFlow-v1.14.8-linux-x64.AppImage
```

> ⚠️ Don't copy commands with an old version — check the exact file name on the Releases page.

### Web mode (Docker, no Electron)

```bash
docker compose up -d
# open http://localhost:8080
```

> The root `docker-compose.yml` is the web build (image `kumaflow:latest`), not the desktop app. Desktop builds come only as exe/dmg/deb/AppImage from Releases.

---

## 🎯 Quick start

```
1. Server: http://your-server:4533 + Navidrome username/password
2. (Optional) Brain: Settings → Brain → URL + Token
3. Like 5–10 tracks → "My Wave" on the home screen → Play
4. Similar to a track: ••• on the track → Vibe Similarity / Radio
5. New releases: subscribe to an artist (bell icon) → "New releases" on the home screen
```

---

## 📸 Screenshots

| Home — My Wave | Library | For you |
|---|---|---|
| <img width="1217" alt="Home — My Wave" src="https://github.com/user-attachments/assets/b3fa6107-3360-434c-93c5-5c7be5bca7d8" /> | <img width="1197" alt="Library" src="https://github.com/user-attachments/assets/e7f6c548-87d9-4995-a715-f536af0c731a" /> | <img width="1204" alt="For you" src="https://github.com/user-attachments/assets/a0e1720b-f261-4df1-bf09-57d837caa06f" /> |

<details>
<summary><b>📚 More: audiobooks and Remote</b></summary>
<br/>

![Audiobooks](media/audiobooks.png)

</details>

---

## 🛠️ Development

**Requirements:** Node.js 20.19+ (CI builds on Node 20) · pnpm 10+ · for Windows builds, Visual Studio 2022 with the C++ workload (node-gyp). Electron 40 is installed as a dependency and does not need a separate install.

```bash
git clone https://github.com/mrSaT13/kumaflow.git
cd kumaflow
pnpm install
pnpm run electron:dev
```

Checks:

```bash
pnpm run typecheck
pnpm run lint
pnpm run test        # Cypress component tests
```

Builds:

```bash
pnpm run build:win    # Windows (x64 + arm64 per electron-builder.yml)
pnpm run build:mac    # macOS
pnpm run build:linux  # Linux (AppImage / deb / tar.gz)
```

Structure (brief): `src/` — renderer (React), `electron/` — main/preload, `resources/` — icons and extras, `media/` — README screenshots, `out/` — build output (never committed).

CI: `.github/workflows/desktop-release.yml` builds Windows installers from a `v*` tag and publishes them to Releases together with `latest.yml`.

Contributions are welcome: Fork → `feature/...` branch → commit → Push → Pull Request.

---

## 📊 Project

![Stars](https://img.shields.io/github/stars/mrSaT13/kumaflow?style=social)
![Forks](https://img.shields.io/github/forks/mrSaT13/kumaflow?style=social)

- **Changelog:** [CHANGES.md](./CHANGES.md)
- **Issues:** [GitHub Issues](https://github.com/mrSaT13/kumaflow/issues)
- **Brain:** [mrSaT13/kumaflow-brain](https://github.com/mrSaT13/kumaflow-brain)
- **Mobile client:** [mrSaT13/KumaFlow_mobile](https://github.com/mrSaT13/KumaFlow_mobile)

---

## 📄 License

Apache-2.0 — see [LICENSE.txt](LICENSE.txt).

## 🙏 Acknowledgements

- [Aonsoku](https://github.com/victoralvesf/aonsoku) — the base it all started from
- [Navidrome](https://www.navidrome.org/) — music server
- [Subsonic](http://www.subsonic.org/) / OpenSubsonic — API standard
- [Audiobookshelf](https://audiobookshelf.org/) — audiobooks
