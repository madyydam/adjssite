# Phase 2 VPS Deployment & HTTPS Guide

Both **Android Chrome** and **iPhone Safari (iOS)** require **HTTPS** for Service Workers and Home Screen PWA installation (`Add to Home Screen` / `Install App`).

## Recommended Lightweight VPS Stack
- **Server:** Any 1 vCPU / 1–2 GB RAM Ubuntu 24.04 VPS (Hetzner, DigitalOcean, Hostinger, AWS Lightsail)
- **Domain:** Point an `A` record (e.g., `sites.yourcompany.com`) to the VPS IP
- **Web Server + Automatic SSL:** **Caddy** (automatically provisions and renews Let's Encrypt HTTPS certificates with zero manual certbot setup)
- **Backend API (Phase 2):** Node.js 20+ (Fastify) + PostgreSQL 16 (or SQLite WAL) managed by PM2 or Docker Compose

## Sample Caddyfile (Serves Built PWA + Proxies Phase 2 API)
```caddy
sites.yourcompany.com {
    encode gzip zstd

    handle /api/* {
        reverse_proxy 127.0.0.1:4000
    }

    handle /uploads/* {
        root * /var/www/construction-site-manager
        file_server
    }

    handle {
        root * /var/www/construction-site-manager/dist
        try_files {path} /index.html
        file_server
    }
}
```

## Quick Local LAN Testing (Before VPS)
1. Build production bundle: `npm run build`
2. Preview locally: `npm run preview -- --host`
3. Note: Over `http://192.168.x.x:4173` (non-HTTPS), browsers disable Service Worker registration except on `localhost`, though the app still runs cleanly in Safari/Chrome using local IndexedDB + `localStorage` fallback. Use `localhost`, Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:4173`), or HTTPS VPS to test full PWA install on mobile phones.
