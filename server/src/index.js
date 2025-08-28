import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';

import authRoutes from './routes/auth.js';
import billingRoutes from './routes/billing.js';
import aiRoutes from './routes/ai.js';
import webhook from './stripe-webhook.js';

const app = express();

app.use(morgan('dev'));
app.use(cookieParser());
app.use(cors({ origin: process.env.FRONTEND_URL, credentials: true }));

// Mount webhook FIRST with raw body
app.use(webhook);

// JSON parser after webhook
app.use(express.json());

app.get('/health', (req, res) => res.json({ ok: true }));

app.use('/api', authRoutes);
app.use('/api', billingRoutes);
app.use('/api', aiRoutes);

const port = process.env.PORT || 4000;
app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
