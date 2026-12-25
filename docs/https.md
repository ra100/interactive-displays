# HTTPS on your own domain, and displays that start without the server

**You do not need this to run a show.** The default is plain HTTP on the local network, where everything works without a domain,
a certificate or internet. HTTPS adds one thing: a display can be reloaded or switched on while the server is away.

Browsers let a page save itself for offline use only over HTTPS. With this setup the server stays on the set's
network, displays open `https://displays.example.com/d`, and nothing is reachable from the internet.

| | Plain `http://<server-ip>:3010` | HTTPS |
|---|---|---|
| Server or network drops while a display is on | keeps its last screen | keeps its last screen |
| Display is reloaded or switched on without the server | browser error page | starts with its last screen, state, pictures and video |
| Certificate, domain | none needed | set up once, renews itself |

To go back to plain HTTP, remove `COMPOSE_PROFILES` and `DISPLAYS_DOMAIN` from `.env`, run `docker compose rm -sf proxy` and
`docker compose up -d`, and open the displays on port 3010 again.

## Set it up

You need a domain whose DNS provider has an API, and Docker Compose 2.24 or later on the server.

1. **Give the server a fixed address** on the set's network (a DHCP reservation on the router), for example `192.168.1.20`.
2. **Point the name at it on the router.** Add a local DNS entry (also called host name, host override or static DNS)
   `displays.example.com` → `192.168.1.20`. No public A record is needed. A router entry also works while the
   set has no internet; a public record would not.
3. **Get the DNS provider's API key.** For Websupport: sign in, open **Security and Login** from your user menu, and under
   **API Authentication & Dynamic DNS** press **Generate New Access**. The key can change all of the account's DNS, so treat it
   like a password.
4. **Put the settings in `.env`** next to `docker-compose.yml` (see `.env.example`):

   ```bash
   COMPOSE_PROFILES=https
   DISPLAYS_DOMAIN=displays.example.com
   ACME_DNS_PROVIDER=websupport
   WEBSUPPORT_API_KEY=...
   WEBSUPPORT_SECRET=...
   ```

   Another provider: put its name from [this list](https://go-acme.github.io/lego/dns/) in `ACME_DNS_PROVIDER` and the variables
   that page names in `.env`.
5. **Start it** with internet available: `docker compose up -d --build`. The certificate takes a few minutes, up to ten
   while the DNS record spreads. `docker compose logs -f proxy` shows any problem.
6. **Open every display at its new address, with its old id:** `https://displays.example.com/d/bridge-1`. A browser keeps
   ids per address, so plain `/d` there would give it a new one. Leave it open for a few seconds while it saves itself.

The old address on port 3010 keeps working, as a way in if DNS fails.

## Where the certificate is kept

In the Docker volume `displays-certs` on the server, as `/certs/acme.json`: the certificate, its private key and the Let's
Encrypt account. Nothing goes into git, and nothing is copied to or installed on the displays, which already trust Let's Encrypt.
Restarts and upgrades keep it. If the volume is lost, the proxy gets a new certificate, which needs internet.

The API key is only in `.env`, which git ignores.

## Internet

Displays never need it. The server needs it for the first certificate and for renewals, which the proxy does by itself about
30 days before the end. Certificates last 90 days, 64 from February 2027 and 45 from 2028, so **put the server online for an hour every
two weeks**, and before moving to a place without internet. If a certificate does run out, displays start from their saved
copy but cannot reach the server until it is renewed or they are opened on port 3010.

## Check that a display is ready

Stop the server (`docker compose stop displays`) and reload the display. It should come back with the same picture and a small
`RECONNECTING` badge. Start the server again and the badge goes away.

## What a display does without the server

- It shows the last published screen the server gave it, in the last show state, with the pictures and video that screen uses.
  Animations, clocks and values that move by themselves keep going.
- Values the server owns (sliders, countdowns) stand still, and buttons that need the server do nothing. Those presses are
  dropped, not sent later. Video buttons on the same screen work.
- Buttons that open another screen need the server.
- `/operator` and `/builder` need the server.

## When it does not work

| What you see | Likely cause |
|---|---|
| The name does not open, the IP address does | The device does not ask the router: turn off "secure DNS" or "private DNS" in the browser or device, or a VPN |
| Certificate warning naming `TRAEFIK DEFAULT CERT` | No certificate yet: wait, then look at `docker compose logs proxy` (a missing or wrong API key shows there) |
| `404 page not found` in plain text | The name in the address is not the one in `DISPLAYS_DOMAIN` |
| The log says it waits for propagation until it gives up | The record has not spread yet, or the network blocks or redirects DNS (port 53). Restart the proxy, or get the certificate on another network |
| Too many attempts at Let's Encrypt | Set `ACME_SERVER` to the staging address in `.env.example` while trying things out. To go back to a real certificate, remove that line and the volume: `docker compose rm -sf proxy && docker volume rm <project>_displays-certs` |
| Port 80 or 443 is taken | Another web server runs on the machine |
