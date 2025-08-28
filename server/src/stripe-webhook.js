import express from 'express';
import Stripe from 'stripe';
import db, { grantCredits } from './db.js';

const router = express.Router();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Use express.raw here; mount before global express.json in index.js
router.post('/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed.', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        const customerEmail = session.customer_details?.email;
        if (customerEmail) {
          db.prepare('UPDATE users SET subscription_status = ? WHERE email = ?').run('active', customerEmail);
          const user = db.prepare('SELECT id FROM users WHERE email = ?').get(customerEmail);
          if (user?.id) grantCredits(user.id, parseInt(process.env.CREDITS_PER_MONTH || '50', 10));
        }
        break;
      }
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object;
        if (invoice.billing_reason === 'subscription_cycle') {
          const customer = await stripe.customers.retrieve(invoice.customer);
          if (customer?.email) {
            const user = db.prepare('SELECT id FROM users WHERE email = ?').get(customer.email);
            if (user?.id) grantCredits(user.id, parseInt(process.env.CREDITS_PER_MONTH || '50', 10));
          }
        }
        break;
      }
      case 'customer.subscription.deleted':
      case 'customer.subscription.paused':
      case 'customer.subscription.canceled': {
        const sub = event.data.object;
        const customer = await stripe.customers.retrieve(sub.customer);
        if (customer?.email) {
          db.prepare('UPDATE users SET subscription_status = ? WHERE email = ?').run('inactive', customer.email);
        }
        break;
      }
      case 'invoice.payment_failed': {
        const invoice = event.data.object;
        const customer = await stripe.customers.retrieve(invoice.customer);
        if (customer?.email) {
          db.prepare('UPDATE users SET subscription_status = ? WHERE email = ?').run('past_due', customer.email);
        }
        break;
      }
      default:
        break;
    }
  } catch (e) {
    console.error('Webhook handler error', e);
    return res.status(500).end();
  }

  res.json({ received: true });
});

export default router;
