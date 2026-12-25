# Deviation: HTTPS proxy and displays that start without the server

## Date
2026-12-25

## Original Plan
One container on one port over plain HTTP. An offline cache for displays was left open, because browsers allow one only
over HTTPS.

## What Changed
1. **An optional second container**: a Traefik proxy behind the compose profile `https`, with a Let's Encrypt certificate proven
   through the DNS provider's API. The show server itself is unchanged and still serves plain HTTP on port 3010.
2. **A service worker** (`packages/app/src/offline/`, built as `/sw.js`) saves the app and the current screen's media on each display.
3. **The last snapshot is kept in the browser**, and shown when a display starts and the server does not answer within 2 seconds.
4. **Presses made without the server are dropped.** Socket.io used to hold them and send them on reconnecting.

## Justification
R asked for offline displays on their own domain with a server that stays on the local network. A DNS challenge needs no open
ports, and Traefik's stock image supports R's DNS provider, where Caddy would need a custom build and has no ready plugin for it.

## Impact
Plain HTTP on the local network stays the default and does everything (R, 2026-12-25); HTTPS only adds starting without the server.
Without the `https` profile nothing changes in deployment. The service worker is hand-written (no Workbox) and handles only
display pages, their files and `/media/`; tools and the API always go to the server.
