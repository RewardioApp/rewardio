# Rewardio Telegram Mini App

A Telegram Mini App starter using Node.js, Express, PostgreSQL and Telegram Web App initData validation.

## Features in this beta build
- Bottom navigation: Home, Tasks, Games, Wallet and Profile.
- Telegram-authenticated account and points balance.
- One-time starter tasks with server-side point awarding.
- Daily quiz with server-side answer validation and one attempt per Telegram user per day.
- Points activity history.
- PostgreSQL-backed users, task claims, quiz claims and point transactions.

## Environment variables
- `BOT_TOKEN`: Telegram bot token (keep secret; configure only in your hosting provider).
- `DATABASE_URL`: PostgreSQL connection string.
- `PGSSLMODE=disable` only if your database provider explicitly requires SSL to be disabled. Otherwise leave unset.

## Deploy
Build command: `npm install`
Start command: `npm start`

The app creates/updates its required database tables on startup. Open `/health` to verify the service.

## Important beta limitations
- Monetag is not integrated yet.
- Withdrawals/redemptions are intentionally disabled; wallet is a points ledger only.
- The daily quiz currently contains a sample question in `server.js`.
- The two starter tasks are one-time claims, not recurring daily tasks.
- Do not promise cash value for points until payout rules, fraud controls, support and a funded redemption process are implemented.
