# Ashen Veil — Authoritative PvP Server / Serveur PvP Autoritaire

Zero-dependency Node 22/24 HTTP + RFC 6455 WebSocket (`/ws`) game server for **Ashen Veil 4v4** (`server/ashen-veil/ashen-server.mjs`). Lives strictly outside `docs/` so GitHub Pages remains purely static.

Serveur autoritaire zéro dépendance (Node 22/24) HTTP + WebSocket RFC 6455 (`/ws`) pour **Ashen Veil 4v4**. Placé hors de `docs/` afin de garder GitHub Pages 100 % statique.

---

## Quick Start / Démarrage rapide

```bash
# Start authoritative WS server only (default 127.0.0.1:8787)
node server/ashen-veil/ashen-server.mjs

# Start server AND serve docs/ locally with strict traversal guard
node server/ashen-veil/ashen-server.mjs --serve-docs

# End-to-end verification (deterministic sim + real RFC 6455 WS suite)
node server/ashen-veil/ashen-verifier.mjs

# Reproducible 120-match 4v4 balance matrix
node server/ashen-veil/ashen-equilibrage.mjs
```

---

## Environment Variables / Variables d'environnement

| Variable | Default | Description |
|---|---|---|
| `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` in containers) |
| `PORT` | `8787` | HTTP + WebSocket port |
| `ASHEN_SERVE_DOCS` | `0` | Set `1` to serve static `docs/` (same as `--serve-docs`) |
| `ASHEN_ALLOWED_ORIGINS` | `localhost` / `127.0.0.1` / same-origin | Comma-separated origin allowlist (e.g. `https://bahira.github.io`) |
| `ASHEN_SECRET` | Ephemeral CSPRNG | HMAC-SHA256 secret signing reconnect seat tokens |
| `ASHEN_MMR_FILE` | *(disabled)* | Optional path for atomic JSON Elo/MMR snapshots (`K=24`, default `1200`) |
| `ASHEN_MAX_CONN_PER_IP` | `16` | Concurrent WebSocket cap per IP |

---

## HTTP & WebSocket Protocol

- **`GET /health`** → `{ ok: true, protocol, tickHz: 60, snapshotHz: 20, rooms, players, uptimeSec, modes: ["1v1","2v2","4v4"], stats }`
- **`GET /ws`** → RFC 6455 WebSocket upgrade (masked client frames, ping/pong, fragmentation, max frame `<= 4096 B`)
- **Messages (`JSON`)**: `hello`, `create_room` (6-char code without `0/O/1/I`), `join_room`, `switch_team` (lobby only), `set_loadout` (lobby only), `queue_join` (`1v1|2v2|4v4`, optional `botFill: true`), `queue_leave`, `start_match`, `input` (`seq`, clamped `x,y`, booleans), `reconnect` (HMAC seat token), `ping`, `leave`.
- **Snapshots (`20 Hz`)**: bare `encodeSnapshot` JSON objects (no `"type"` wrapper on wire, scalar `ak: ackSeq` sent only when changed): keyframes carry `k: 1, v, s, t, m, vr, r, df, ic, cb, F, P?`; deltas carry `{ s, t, b?, P?, df?, ic?, cb?, r?, ak? }` (`~2.6–2.7 KiB/s/player` in active 4v4, `< 3 KiB/s/player`). Rare parry/block/cover cues emit as `combat_cue` events.

---

## Security Guarantees / Garanties de sécurité

- **Authoritative `60 Hz` tick loop** calling `docs/games/ashen-veil/src/core/sim.mjs` (`stepSquad`).
- **Locked loadouts**: sanitized loadout frozen into `room.lockedLoadouts` at match start; mid-match loadout changes are rejected and emit a `loadout_locked` warning event.
- **Lag compensation**: `<= 120 ms` rewind ring buffer (`>= 10` ticks) validates incoming parry windows fairly within RTT budget.
- **HMAC-SHA256 seat tokens** (`timingSafeEqual`) + `30 s` reconnect grace with instant AI bot takeover while disconnected.
- **Anti-AFK**: `15 s` inactivity triggers seamless bot takeover; resumes player control on next active input.
- **Rate limiting & caps**: `<= 90 msgs/s` per socket (warning/drop; `1008` close on sustained flood `> 270 msgs/s`), max frame `4 KiB`, per-IP connection cap.
- **HTTP hardening**: strict `Origin` allowlist (`403`), `CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, double-decode & `realpath` path traversal guard.
- **Signed receipts**: `createComputeReceipt('ashen-match-result', ...)` FIPS 180-4 SHA-256 receipt emitted at match end alongside updated Elo/MMR.

---

## Offline Fallback on GitHub Pages

When hosted statically on GitHub Pages (no Node backend running), the client probes `GET /health` once with a short timeout and automatically switches to **Local / AI / Crypt / Pact / Weekly / Ghost** modes with zero retry loops or console errors.

---

## Fly.io / Railway Deployment Snippet

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY docs/engine ./docs/engine
COPY docs/games/ashen-veil/src ./docs/games/ashen-veil/src
COPY server/ashen-veil ./server/ashen-veil
ENV HOST=0.0.0.0 PORT=8080 ASHEN_ALLOWED_ORIGINS=https://bahira.github.io
EXPOSE 8080
CMD ["node", "server/ashen-veil/ashen-server.mjs"]
```

- **Fly.io**: `fly launch --no-deploy`, set `fly secrets set ASHEN_SECRET=$(openssl rand -hex 32)`, mount optional volume for `ASHEN_MMR_FILE=/data/mmr.json`, then `fly deploy`.
- **Railway**: connect repo, set `ASHEN_SECRET` and `ASHEN_ALLOWED_ORIGINS`, set start command `node server/ashen-veil/ashen-server.mjs`.
