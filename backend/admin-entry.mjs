// Direct Cloudflare Access requests only. Bundle HTML as text, never as public assets.
import api, {ownerAllowed} from './admin-worker.mjs';
import page from './admin/index.html';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/admin/')) return api.fetch(request, env, ctx);
    const headers = new Headers({
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY'
    });
    const deny = status => new Response(null, {status, headers});
    if (request.method !== 'GET' || url.pathname !== '/' || url.search) return deny(404);
    if (env.ADMIN_ENABLED !== 'true' || !env.DB) return deny(503);
    if (url.protocol !== 'https:' || url.origin !== env.ADMIN_ORIGIN ||
        !await ownerAllowed(env, ctx)) return deny(403);

    const nonce = crypto.randomUUID().replaceAll('-', '');
    headers.set('Content-Type', 'text/html; charset=utf-8');
    headers.set('Content-Security-Policy', [
      "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
      "form-action 'none'", "connect-src 'self'", "style-src 'unsafe-inline'",
      "script-src 'nonce-" + nonce + "'"
    ].join('; '));
    return new Response(page.replace('<script>', '<script nonce="' + nonce + '">'), {headers});
  }
};
