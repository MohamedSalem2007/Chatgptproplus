import express from 'express';
import fetch from 'node-fetch';
import { requireAuth } from '../middleware/auth.js';
import db, { creditsRemaining, ensureCreditsRow, useCredits } from '../db.js';

const router = express.Router();
const WORDS_PER_CREDIT = parseInt(process.env.WORDS_PER_CREDIT || '1000', 10);

function requireActiveOrTrial(req, res, next) {
  const row = db.prepare('SELECT subscription_status FROM users WHERE id = ?').get(req.user.id);
  const credits = creditsRemaining(req.user.id);
  if (row?.subscription_status === 'active' || credits > 0) return next();
  return res.status(402).json({ error: 'Subscription or credits required' });
}

function hardLimit(text) {
  const words = (text || '').split(/\s+/);
  if (words.length <= WORDS_PER_CREDIT) return text || '';
  return words.slice(0, WORDS_PER_CREDIT).join(' ');
}

function consumeOneCredit(user_id) {
  ensureCreditsRow(user_id);
  useCredits(user_id, 1);
}

// Generate (free)
router.post('/generate', requireAuth, async (req, res) => {
  const { prompt } = req.body;
  if (!prompt) return res.status(400).json({ error: 'prompt required' });
  try {
    const r = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4o-mini', input: prompt })
    });
    const data = await r.json();
    const text = data?.output?.[0]?.content?.[0]?.text || data?.content?.[0]?.text || data?.choices?.[0]?.message?.content || '';
    res.json({ text });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'OpenAI error' });
  }
});

// Humanize (1 credit, max 1000 words)
router.post('/humanize', requireAuth, requireActiveOrTrial, async (req, res) => {
  const { text, humanizer } = req.body;
  if (!text) return res.status(400).json({ error: 'text required' });
  if (creditsRemaining(req.user.id) <= 0) return res.status(402).json({ error: 'No credits remaining' });
  try {
    const toSend = (text || '').replace(/\n/g, '\n\n');
    const r = await fetch('https://human.undetectable.ai/humanize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'API-Key': process.env.UNDETECTABLE_API_KEY },
      body: JSON.stringify({ humanizer: humanizer || process.env.UNDETECTABLE_HUMANIZER || 'undetectable', text: toSend })
    });
    const data = await r.json();
    let output = data?.humanized || data?.data || data?.result || '';
    output = hardLimit(output);
    consumeOneCredit(req.user.id);
    const remaining = creditsRemaining(req.user.id);
    res.json({ text: output, credits_remaining: remaining });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Undetectable API error' });
  }
});

// Balance
router.get('/credits', requireAuth, (req, res) => {
  const remaining = creditsRemaining(req.user.id);
  res.json({ credits_remaining: remaining, words_per_credit: WORDS_PER_CREDIT });
});

export default router;
