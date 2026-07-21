# Pencil Capture

An iPad PWA that captures Apple Pencil handwriting and sends the ink straight to
**today's Logseq journal** as a self-contained SVG image block. It began as a
capture-accuracy test; that telemetry now lives in a collapsible Debug drawer.

Built with Bun, Vite, TypeScript and `vite-plugin-pwa`. Ink is serialised by the
reused `src/ink.js` (unmodified). Writes to the graph go through a small local
**sidecar** that shells out to the `logseq` CLI.

## Architecture

A browser cannot run the `logseq` CLI, so a tiny Bun HTTP server (the sidecar)
does, and the PWA only ever speaks same-origin `fetch` to it through Vite's proxy.

```
iPad PWA ──fetch /logseq-cli/journal/append──> Vite proxy ──> Sidecar (Bun :12316) ──spawn──> logseq upsert block ──> vaulty journal
```

- `sidecar/server.ts` — Bun server; one `runLogseq()` spawn helper, plus
  `GET /graph`, `GET /sync/status`, and `POST /journal/append`.
- `vite.config.ts` — proxies `/logseq-cli/*` to the sidecar (same-origin, no
  CORS) and configures the PWA. The service worker treats `/logseq-cli` as
  network-only, so graph writes are never cached.
- `src/api.ts` — thin `fetch` client. `src/journal.ts` — today's journal title.

## Setup

```sh
bun install
cp .env.example .env.development   # then edit
```

`.env.development`:

```
LOGSEQ_GRAPH=vaulty     # the DB-version graph to write to (required)
SIDECAR_PORT=12316
ALLOWED_HOSTS=          # comma-separated hostnames for LAN/VPN-by-name access
```

## Running

```sh
bun run start    # runs the sidecar and Vite together; Ctrl-C stops both
```

Vite prints a `Network:` URL such as `http://10.10.0.200:5173/`. Open it in
Safari on the iPad (same Wi-Fi) and draw. The
sidecar runs on the Mac; the iPad reaches it only through the Vite proxy, so the
Mac must be the one serving the app.

Other scripts: `bun run sidecar` (sidecar alone), `bun run dev` (Vite alone),
`bun run build` then `bun run preview` (production bundle on the LAN),
`bun run icons` (regenerate placeholder icons), `bun run test` (sidecar tests).

### Running in Production

Build the app, then serve the static build and the sidecar API from a single
Bun server on port 5174:

```sh
bun run build
bun run serve
```

`bun run serve` starts `sidecar/serve.ts`, which serves `dist/` (with an
`index.html` fallback for client-side routes) and handles `/logseq-cli/*` API
requests in the same process — no Vite involved. It reads `LOGSEQ_GRAPH` like
the dev sidecar, and the port can be overridden with `PORT`. The PWA
service worker only activates with the production build, so installed PWAs
auto-update from this server.

## Using it

- **Draw / Erase** — segmented selector. Erase is a whole-stroke eraser: drag the
  pen over a stroke to remove it (a ring cursor shows the reach). Both respect
  Pen only.
- **Undo** removes the last drawn stroke; **Clear** empties the canvas; **Save**
  repaints the canvas cleanly from the stored strokes. Live ink is drawn
  incrementally — nothing does a full redraw until Save, Undo, Clear, or a rotate.
- **Send to Logseq** serialises the strokes with `inkToLogseqImageMin` and appends
  the `![](data:image/svg+xml,…)` block to today's journal page (titled like
  `Jun 8th, 2026`). On success the canvas **auto-clears** for the next note. On
  failure the drawing is kept and the block is placed in **Debug → Last export**
  (with Copy) so you can paste it across by hand.
- **Debug** drawer holds the live diagnostics, the Pen only / Pressure width
  toggles, and the last-export preview.

## Diagnostics (Debug drawer)

Draw a few unhurried strokes, varying pressure and angle, then read the panel:

| Field | Working capture looks like |
| --- | --- |
| **Pointer type** | `pen` while drawing with the Pencil. |
| **Strokes / Points** | Strokes increments per pen-down→up; Points climbs fast. |
| **Pressure last/min/max** | Varies with how hard you press; flat `0.000` means no pressure. |
| **Coalesced / move avg & last** | **Above 1** — the headline result; the Pencil samples faster than the frame rate. A steady `1` means the high rate is lost. |
| **Tilt X / Tilt Y** | Non-zero and changing as you angle the Pencil. |
| **Sample rate** | Tens to ~240 Hz; well above the display refresh. |

The sync light in the header reflects `logseq sync status`: green synced, amber
pending, red error / sidecar unreachable.

## Caveats

- **Installing to the Home Screen needs HTTPS.** A plain-HTTP LAN address is not a
  secure context, so full PWA install / offline behaviour requires serving over
  HTTPS (a local TLS reverse proxy in front of Vite, or a tunnel). Capture and the
  journal export work fine over plain HTTP without installing.
- **Journal page format** is assumed to be `MMM Do, YYYY` (the graph default). If
  your graph uses a different journal title format, adjust `src/journal.ts`.
