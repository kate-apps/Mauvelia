// Shared payment helpers for the Netlify Functions.
// Secrets come only from Netlify environment variables, never from the browser.
//   STRIPE_SECRET_KEY  (required)  Stripe secret key (sk_live_/sk_test_) or restricted key (rk_live_/rk_test_)
//   STRIPE_PRICE_ID    (optional)  price_...; if missing, the product is looked up by name
import crypto from 'node:crypto';
import { APP } from './app.mjs';

export { APP };

const API = 'https://api.stripe.com/v1';
const STRIPE_VERSION = '2025-03-31.basil';

export class PayError extends Error {
  constructor(code, status = 400, message = code) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function secretKey() {
  const k = String(process.env.STRIPE_SECRET_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!k) { console.error('STRIPE_SECRET_KEY is missing'); throw new PayError('not_configured', 503); }
  if (!/^(sk|rk)_(live|test)_/.test(k)) { console.error('STRIPE_SECRET_KEY has an unexpected format, starts with', k.slice(0, 3)); throw new PayError('not_configured', 503); }
  return k;
}

export async function stripe(path, { method = 'GET', form } = {}) {
  const headers = { Authorization: 'Bearer ' + secretKey(), 'Stripe-Version': STRIPE_VERSION };
  let body;
  if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  }
  const res = await fetch(API + path, { method, headers, body });
  let data = {};
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok) {
    console.error('Stripe error', res.status, data?.error?.type, data?.error?.code, data?.error?.message);
    throw new PayError('stripe_error', 502, data?.error?.message || 'Stripe error');
  }
  return data;
}

let cachedPrice = null;
export async function priceId() {
  if (process.env.STRIPE_PRICE_ID) return process.env.STRIPE_PRICE_ID;
  if (cachedPrice) return cachedPrice;
  const query = `active:'true' AND name:'${APP.productName}'`;
  const r = await stripe('/products/search?query=' + encodeURIComponent(query) + '&expand[]=data.default_price');
  const product = (r.data || []).find(p => p.name === APP.productName && p.default_price);
  if (!product) throw new PayError('product_not_found', 503);
  cachedPrice = typeof product.default_price === 'string' ? product.default_price : product.default_price.id;
  return cachedPrice;
}

const b64u = buf => Buffer.from(buf).toString('base64url');

function sign(payload) {
  return crypto.createHmac('sha256', 'license:' + APP.id + ':' + secretKey()).update(payload).digest('base64url');
}

export function makeToken(sessionId) {
  const payload = b64u(JSON.stringify({ a: APP.id, s: sessionId, t: Math.floor(Date.now() / 1000) }));
  return payload + '.' + sign(payload);
}

export function checkToken(token) {
  if (typeof token !== 'string' || !/^[\w-]+\.[\w-]+$/.test(token)) return false;
  const [payload, sig] = token.split('.');
  const good = sign(payload);
  if (good.length !== sig.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).a === APP.id; } catch { return false; }
}

// A session counts as a purchase of this app only if it was created by our checkout
// function (metadata.app) and it is fully paid.
export function isPaidSession(s) {
  return !!s && s.object === 'checkout.session' && s.status === 'complete' &&
    s.payment_status === 'paid' && s.metadata && s.metadata.app === APP.id;
}

export function siteUrl(req) {
  const env = process.env.URL;
  if (env && /^https:\/\//.test(env)) return env.replace(/\/$/, '');
  return new URL(req.url).origin;
}

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function fail(err) {
  if (err instanceof PayError) return json({ error: err.code }, err.status);
  console.error(err);
  return json({ error: 'server_error' }, 500);
}
