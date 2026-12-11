// POST /.netlify/functions/checkout?lang=fi|en
// Creates a Stripe Checkout Session (Managed Payments) and returns its URL.
import { APP, stripe, priceId, siteUrl, json, fail, PayError } from '../lib/pay.mjs';

export default async (req) => {
  try {
    if (req.method !== 'POST') throw new PayError('method_not_allowed', 405);
    const lang = new URL(req.url).searchParams.get('lang') === 'en' ? 'en' : 'fi';
    const base = siteUrl(req);
    const session = await stripe('/checkout/sessions', {
      method: 'POST',
      form: {
        mode: 'payment',
        'line_items[0][price]': await priceId(),
        'line_items[0][quantity]': '1',
        'managed_payments[enabled]': 'true',
        locale: lang,
        'metadata[app]': APP.id,
        success_url: base + '/?checkout=success&session_id={CHECKOUT_SESSION_ID}',
        cancel_url: base + '/?checkout=cancel',
      },
    });
    if (!session.url) throw new PayError('no_checkout_url', 502);
    return json({ url: session.url });
  } catch (err) {
    return fail(err);
  }
};
