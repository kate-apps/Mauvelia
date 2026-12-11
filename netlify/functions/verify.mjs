// GET /.netlify/functions/verify?session_id=cs_...
// Checks with Stripe that the Checkout Session is paid and belongs to this app,
// then returns a signed unlock token that the app keeps in this browser.
import { stripe, makeToken, isPaidSession, json, fail, PayError } from '../lib/pay.mjs';

export default async (req) => {
  try {
    if (req.method !== 'GET') throw new PayError('method_not_allowed', 405);
    const id = new URL(req.url).searchParams.get('session_id') || '';
    if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(id)) throw new PayError('bad_session', 400);
    const session = await stripe('/checkout/sessions/' + encodeURIComponent(id));
    if (!isPaidSession(session)) return json({ paid: false });
    return json({ paid: true, token: makeToken(session.id) });
  } catch (err) {
    return fail(err);
  }
};
