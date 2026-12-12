# CI World Coaching Network — isolated development

- Existing approved visual preview: https://ci-world-coaching-network-preview.onrender.com/index.html
- Working fictional-data app: https://ci-world-coaching-network-dev.onrender.com/
- Founder: /coaches/angelo-segarra
- Accounts: /account; dashboard: /dashboard; reviewer: /admin
- Pilot guide: /onboarding; privacy: /privacy

Run `npm ci`, then `NETWORK_MODE=demo npm start` in this folder. For local durability use NETWORK_DATA_DIR pointing to a private directory outside git. Never use production connection strings. `npm test` runs network/API simulations; `node browser-check.mjs` runs desktop and Android Pixel 7 emulation (requires Playwright Chromium). Set NETWORK_TEST_URL for the deployed demo; do not run destructive fictional fixture editing checks against production.

See ARCHITECTURE.md, PILOT_AND_RECOVERY_PLAN.md and VERIFICATION.md for actual scope, evidence and remaining launch gates. The hosted preview is explicitly ephemeral and accepts only fictional email addresses ending in `.example`. Its shared demo password is shown on the sign-in page; this is not a security model for genuine accounts.
