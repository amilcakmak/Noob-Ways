# Deployment Guide — Noobs-Ways

1. Run `npm run lint && npm test && npm run build`.
2. Deploy `dist/` to any static host (or run `node server.ts` on Node/Cloud Run to include `/api/strategy`).
3. Firebase configuration:
   - Configured via `firebase-applet-config.json` with explicit `firestoreDatabaseId`.
   - Lint rules with `npx eslint firestore.rules` and deploy updated `firestore.rules` whenever `firebase-blueprint.json` changes.
4. PWA Installation:
   - Served over HTTPS, Chromium displays the in-app **Install App** button (Settings).
   - iOS Safari shows guided **Add to Home Screen** steps using `public/apple-touch-icon.png`.
5. Future Capacitor Android Packaging:
   - `npx cap init Noobs-Ways com.noobsways.app --web-dir=dist`
   - `npx cap add android && npx cap sync`
