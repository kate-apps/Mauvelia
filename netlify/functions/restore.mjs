// POST /.netlify/functions/restore   body: {"email":"..."}
// Lets a buyer unlock the app on a new device with the email used at checkout.
// The answer is the same shape whether or not a purchase is found.
import { stripe, makeToken, isPaidSession, json, fail, PayError } from '../lib/pay.mjs';

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export default async (req) => {
  try {
    if (req.method !== 'POST') throw new PayError('method_not_allowed', 405);
    let body = {};
    try { body = await req.json(); } catch { /* empty */ }
    const email = String(body.email || '').trim().toLowerCase();
    if (!EMAIL.test(email)) throw new PayError('bad_email', 400);
    const list = await stripe('/checkout/sessions?limit=100&status=complete&customer_details[email]=' + encodeURIComponent(email));
    const found = (list.data || []).find(isPaidSession);
    return json(found ? { found: true, token: makeToken(found.id) } : { found: false });
  } catch (err) {
    return fail(err);
  }
};
