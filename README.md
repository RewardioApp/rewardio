# Rewardio — Telegram Mini App starter

This repository contains the first working scaffold for Rewardio:
- Telegram Web App front end
- Express backend
- Server-side Telegram `initData` verification
- PostgreSQL-backed user points and one-time demo task claims

## Important
This is a starter, not a finished rewards business. Monetag is **not connected yet**. Do not promise or award points for ad views until the Monetag SDK and verified server-to-server postback are configured. Do not put bot tokens or secrets in frontend files or commit them to GitHub.

## Environment variables
- `BOT_TOKEN`: token from BotFather (server only)
- `DATABASE_URL`: PostgreSQL connection string
- `PGSSLMODE=disable`: optional, only if your database does not use SSL

## Run locally
1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Set `BOT_TOKEN` and `DATABASE_URL`.
4. Run `npm start`.
5. Open the app inside Telegram after setting its HTTPS URL with BotFather.

## Deploy
Deploy as a Node web service with build command `npm install` and start command `npm start`. Add the environment variables in the hosting dashboard. A persistent PostgreSQL database is required for user balances; do not rely on a temporary local filesystem for points.

## Before public launch
- Configure the Telegram Mini App URL and menu button.
- Add a production PostgreSQL database and backups.
- Add rate limiting, abuse prevention, task rules and admin review.
- Integrate Monetag using the exact SDK and postback instructions from your publisher dashboard.
- Validate all ad callbacks on the server before crediting any ad-related reward.
- Add privacy policy, terms, reward rules and contact details.
