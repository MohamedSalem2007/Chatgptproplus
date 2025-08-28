import Database from 'better-sqlite3';

const db = new Database('data.sqlite');
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  stripe_customer_id TEXT,
  subscription_status TEXT DEFAULT 'inactive',
  created_at TEXT DEFAULT (datetime('now'))
);

-- credits are granted and used per calendar month
CREATE TABLE IF NOT EXISTS credits_period (
  user_id INTEGER NOT NULL,
  period TEXT NOT NULL,          -- YYYY-MM
  credits_granted INTEGER DEFAULT 0,
  credits_used INTEGER DEFAULT 0,
  PRIMARY KEY (user_id, period)
);
`);

export function getPeriod(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}

export function ensureCreditsRow(user_id) {
  const period = getPeriod();
  db.prepare('INSERT OR IGNORE INTO credits_period (user_id, period) VALUES (?, ?)').run(user_id, period);
  return db.prepare('SELECT * FROM credits_period WHERE user_id = ? AND period = ?').get(user_id, period);
}

export function grantCredits(user_id, n) {
  const period = getPeriod();
  db.prepare('INSERT OR IGNORE INTO credits_period (user_id, period, credits_granted, credits_used) VALUES (?, ?, 0, 0)')
    .run(user_id, period);
  db.prepare('UPDATE credits_period SET credits_granted = COALESCE(credits_granted,0) + ? WHERE user_id = ? AND period = ?')
    .run(n, user_id, period);
}

export function useCredits(user_id, n) {
  const period = getPeriod();
  db.prepare('UPDATE credits_period SET credits_used = COALESCE(credits_used,0) + ? WHERE user_id = ? AND period = ?')
    .run(n, user_id, period);
}

export function creditsRemaining(user_id) {
  const period = getPeriod();
  const row = db.prepare('SELECT COALESCE(credits_granted,0) AS g, COALESCE(credits_used,0) AS u FROM credits_period WHERE user_id = ? AND period = ?')
    .get(user_id, period) || { g: 0, u: 0 };
  return Math.max(0, row.g - row.u);
}

export default db;
