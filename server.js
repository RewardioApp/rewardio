const express = require("express");
const crypto = require("crypto");
const { Pool } = require("pg");

const app = express();
app.use(express.json());
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN;
const DATABASE_URL = process.env.DATABASE_URL;
const pool = DATABASE_URL ? new Pool({
  connectionString: DATABASE_URL,
  ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false }
}) : null;

async function initDb() {
  if (!pool) {
    console.warn("DATABASE_URL is missing. API data features will not work until PostgreSQL is configured.");
    return;
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      telegram_id BIGINT PRIMARY KEY,
      username TEXT,
      first_name TEXT,
      points INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS task_claims (
      id BIGSERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL REFERENCES users(telegram_id),
      task_id TEXT NOT NULL,
      claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (telegram_id, task_id)
    );
    CREATE TABLE IF NOT EXISTS point_transactions (
      id BIGSERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL REFERENCES users(telegram_id),
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      points INTEGER NOT NULL CHECK (points > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS quiz_claims (
      id BIGSERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL REFERENCES users(telegram_id),
      quiz_date DATE NOT NULL DEFAULT CURRENT_DATE,
      correct BOOLEAN NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (telegram_id, quiz_date)
    );
  `);
}

function verifyTelegramInitData(initData) {
  if (!BOT_TOKEN || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");

  const entries = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const calculated = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const a = Buffer.from(calculated, "hex");
  const b = Buffer.from(hash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null;

  try {
    return JSON.parse(params.get("user") || "null");
  } catch {
    return null;
  }
}

async function requireTelegramUser(req, res, next) {
  const initData = req.get("x-telegram-init-data");
  const user = verifyTelegramInitData(initData);
  if (!user || !user.id) {
    return res.status(401).json({ error: "Open this app inside Telegram to continue." });
  }
  if (!pool) return res.status(503).json({ error: "Database is not configured yet." });

  try {
    await pool.query(
      `INSERT INTO users (telegram_id, username, first_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (telegram_id) DO UPDATE
       SET username = EXCLUDED.username, first_name = EXCLUDED.first_name`,
      [String(user.id), user.username || null, user.first_name || null]
    );
    req.telegramUser = user;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load your account." });
  }
}

app.get("/health", (_req, res) => res.json({ ok: true, app: "Rewardio" }));

app.get("/api/me", requireTelegramUser, async (req, res) => {
  const result = await pool.query(
    "SELECT telegram_id, username, first_name, points FROM users WHERE telegram_id = $1",
    [String(req.telegramUser.id)]
  );
  res.json({ user: result.rows[0] });
});

const TASKS = [
  { id: "daily-checkin", title: "Daily check-in", description: "Visit Rewardio today.", points: 5 },
  { id: "quick-quiz", title: "Quick quiz", description: "Answer a daily question.", points: 10 }
];

app.get("/api/tasks", requireTelegramUser, async (req, res) => {
  const claims = await pool.query(
    "SELECT task_id FROM task_claims WHERE telegram_id = $1",
    [String(req.telegramUser.id)]
  );
  const claimed = new Set(claims.rows.map(r => r.task_id));
  res.json({ tasks: TASKS.map(t => ({ ...t, claimed: claimed.has(t.id) })) });
});

app.post("/api/tasks/:taskId/claim", requireTelegramUser, async (req, res) => {
  const task = TASKS.find(t => t.id === req.params.taskId);
  if (!task) return res.status(404).json({ error: "Task not found." });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO task_claims (telegram_id, task_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id`,
      [String(req.telegramUser.id), task.id]
    );
    if (!inserted.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This task has already been claimed." });
    }
    const updated = await client.query(
      "UPDATE users SET points = points + $1 WHERE telegram_id = $2 RETURNING points",
      [task.points, String(req.telegramUser.id)]
    );
    await client.query(
      "INSERT INTO point_transactions (telegram_id, type, title, points) VALUES ($1, 'task', $2, $3)",
      [String(req.telegramUser.id), task.title, task.points]
    );
    await client.query("COMMIT");
    res.json({ ok: true, awarded: task.points, points: updated.rows[0].points });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: "Could not claim task." });
  } finally {
    client.release();
  }
});


const DAILY_QUIZ = {
  question: "Which planet is known as the Red Planet?",
  options: ["Venus", "Mars", "Jupiter", "Mercury"],
  correctAnswer: 1,
  points: 15
};

app.get("/api/quiz/today", requireTelegramUser, async (req, res) => {
  const result = await pool.query(
    "SELECT 1 FROM quiz_claims WHERE telegram_id = $1 AND quiz_date = CURRENT_DATE",
    [String(req.telegramUser.id)]
  );
  res.json({
    question: DAILY_QUIZ.question,
    options: DAILY_QUIZ.options,
    points: DAILY_QUIZ.points,
    completed: result.rowCount > 0
  });
});

app.post("/api/quiz/answer", requireTelegramUser, async (req, res) => {
  const answer = Number(req.body?.answer);
  if (!Number.isInteger(answer) || answer < 0 || answer >= DAILY_QUIZ.options.length) {
    return res.status(400).json({ error: "Choose one of the available answers." });
  }
  const correct = answer === DAILY_QUIZ.correctAnswer;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const claimed = await client.query(
      "INSERT INTO quiz_claims (telegram_id, correct) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id",
      [String(req.telegramUser.id), correct]
    );
    if (!claimed.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "You have already played today's quiz." });
    }
    let points = 0;
    if (correct) {
      const updated = await client.query(
        "UPDATE users SET points = points + $1 WHERE telegram_id = $2 RETURNING points",
        [DAILY_QUIZ.points, String(req.telegramUser.id)]
      );
      points = updated.rows[0].points;
      await client.query(
        "INSERT INTO point_transactions (telegram_id, type, title, points) VALUES ($1, 'quiz', 'Daily quiz', $2)",
        [String(req.telegramUser.id), DAILY_QUIZ.points]
      );
    } else {
      const current = await client.query("SELECT points FROM users WHERE telegram_id = $1", [String(req.telegramUser.id)]);
      points = current.rows[0].points;
    }
    await client.query("COMMIT");
    res.json({ ok: true, correct, awarded: correct ? DAILY_QUIZ.points : 0, points });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: "Could not submit your answer." });
  } finally {
    client.release();
  }
});

app.get("/api/wallet/history", requireTelegramUser, async (req, res) => {
  const result = await pool.query(
    "SELECT type, title, points, created_at FROM point_transactions WHERE telegram_id = $1 ORDER BY created_at DESC LIMIT 30",
    [String(req.telegramUser.id)]
  );
  res.json({ items: result.rows });
});

app.get("/api/config", (_req, res) => {
  res.json({ monetagEnabled: false, message: "Monetag integration will be enabled after your publisher SDK details and postback settings are configured." });
});

app.get("*", (_req, res) => res.sendFile(require("path").join(__dirname, "public", "index.html")));

initDb().then(() => {
  app.listen(PORT, () => console.log(`Rewardio listening on ${PORT}`));
}).catch(err => {
  console.error("Database initialization failed:", err);
  process.exit(1);
});
