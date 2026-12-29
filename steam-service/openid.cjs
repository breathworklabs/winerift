const { randomBytes } = require('node:crypto');
const lifetime = 4 * 60 * 1000;
const random = () => randomBytes(32).toString('hex');
const browserHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};
function page(res, status, title, message, english) {
  res.writeHead(status, { ...browserHeaders, 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>WineRift · Steam</title>
 <style>body{margin:0;background:#10151e;color:#f6f8fc;font:17px/1.55 system-ui;min-height:100vh;display:grid;place-items:center}main{margin:1.4rem;max-width:31rem;padding:clamp(1.5rem,5vw,3rem);border:1px solid #354055;border-radius:22px;background:#1a2230}b{color:#89d3ff;letter-spacing:.07em}h1{font-size:1.6rem;line-height:1.2}p{color:#dae3f0}p[lang]{border-top:1px solid #354055;padding-top:1rem;font-size:.9rem;color:#afc0d7}</style>
 <main><b>WineRift · Steam</b><h1>${title}</h1><p>${message}</p><p lang="en">${english}</p></main></html>`);
}
function failed(res) {
  page(
    res,
    400,
    'Logowanie nie powiodło się',
    'Wróć do WineRift i rozpocznij logowanie ponownie. Użyj tej samej sieci w aplikacji i w przeglądarce.',
    'Sign-in failed or expired. Try again in WineRift with the browser and app on the same network.'
  );
}
function redirects(res, target, cookie) {
  res.writeHead(303, { ...browserHeaders, Location: target, 'Set-Cookie': cookie });
  res.end();
}
function openid({ now, fail, endpoint, ns, verifyAssertion, issueSession }) {
  // One Railway replica. No pending login or Steam assertion is saved to disk.
  const pending = new Map();
  function drop(ticket) {
    const entry = pending.get(ticket);
    if (entry) clearTimeout(entry.timer);
    pending.delete(ticket);
  }
  function current(ticket, origin) {
    const entry = pending.get(ticket);
    if (!entry || entry.origin !== origin || entry.expires <= now()) fail(401);
    return entry;
  }
  function start(origin, device, source) {
    if (pending.size >= 512) fail(429);
    const ticket = random();
    const timer = setTimeout(() => drop(ticket), lifetime);
    timer.unref();
    pending.set(ticket, { origin, device, source, timer, expires: now() + lifetime, phase: 'new' });
    return { ticket };
  }
  function finish(ticket, origin, device, cancel) {
    const entry = current(ticket, origin);
    if (entry.device !== device) fail(401);
    if (cancel) {
      drop(ticket);
      return { cancelled: true };
    }
    if (['new', 'browser', 'verifying'].includes(entry.phase)) return { pending: true };
    drop(ticket);
    if (entry.phase === 'cancelled') return { cancelled: true };
    if (entry.phase !== 'ready') fail(entry.error || 401);
    return issueSession(entry.id, device);
  }
  async function browser(req, res, origin, source) {
    try {
      const match = req.url.match(/^\/openid\/(start|return)\/([a-f0-9]{64})(?:\?([^#]*))?$/);
      if (!match) fail();
      const [, action, ticket, query] = match;
      const entry = current(ticket, origin);
      const secure = origin.startsWith('https:');
      const name = (secure ? '__Host-' : '') + 'wr-' + ticket;
      const flags = '; Path=/; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : '');
      const callback = origin + '/openid/return/' + ticket;
      if (action === 'start') {
        if (entry.phase !== 'new' || entry.source !== source || query !== undefined) fail();
        entry.cookie = random();
        entry.phase = 'browser';
        const redirect = new URL(endpoint);
        redirect.search = new URLSearchParams({
          'openid.ns': ns,
          'openid.mode': 'checkid_setup',
          'openid.return_to': callback,
          'openid.realm': origin + '/',
          'openid.claimed_id': ns + '/identifier_select',
          'openid.identity': ns + '/identifier_select',
        });
        return redirects(res, redirect.href, name + '=' + entry.cookie + '; Max-Age=240' + flags);
      }
      if (entry.phase !== 'browser' || !req.headers.cookie?.split(/;\s*/).includes(name + '=' + entry.cookie))
        fail();
      const params = new URLSearchParams(query);
      if (params.get('openid.mode') === 'cancel') {
        entry.phase = 'cancelled';
        return redirects(res, '/openid/cancelled', name + '=; Max-Age=0' + flags);
      }
      entry.phase = 'verifying';
      try {
        const id = await verifyAssertion(params, callback, entry.device);
        if (current(ticket, origin) !== entry) fail();
        entry.id = id;
        entry.phase = 'ready';
      } catch (error) {
        entry.phase = 'failed';
        entry.error = error.status || 503;
        throw error;
      }
      return redirects(res, '/openid/done', name + '=; Max-Age=0' + flags);
    } catch {
      failed(res);
    }
  }
  function result(req, res) {
    if (req.url === '/openid/done')
      page(
        res,
        200,
        'Steam potwierdził logowanie',
        'Wróć do WineRift, aby sprawdzić synchronizację biblioteki. Możesz zamknąć tę kartę.',
        'Steam confirmed your sign-in. Return to WineRift to check library sync. You can close this tab.'
      );
    else if (req.url === '/openid/cancelled')
      page(
        res,
        200,
        'Anulowano logowanie',
        'Możesz zamknąć tę kartę i wrócić do WineRift.',
        'Sign-in cancelled. Close this tab and return to WineRift.'
      );
    else return false;
    return true;
  }
  return {
    start,
    finish,
    browser,
    result,
    close: () => {
      for (const ticket of pending.keys()) drop(ticket);
    },
  };
}
module.exports = { openid };
