const repository = 'https://api.github.com/repos/veyra-star/reba-u13';
const siteOrigin = 'https://veyra-star.github.io';
const publication = `${siteOrigin}/reba-u13/data/campionato.json`;
const encode = new TextEncoder();
const receiptLifetime = 60 * 60 * 1000;
const receiptSecret = env => `${env.GITHUB_TOKEN}:${env.ADMIN_PASSWORD}`;

function json(body, status, origin, extra = {}) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      Vary: 'Origin',
      ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
      ...extra,
    },
  });
}

function github(path, env, body) {
  return fetch(repository + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${env.GITHUB_TOKEN.trim()}`,
      'X-GitHub-Api-Version': '2026-03-10',
      'User-Agent': 'reba-u13-controllo-fip',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey('raw', encode.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encode.encode(value)));
  return Array.from(signature, byte => byte.toString(16).padStart(2, '0')).join('');
}

function sameSignature(left, right) {
  let difference = 0;
  for (let i = 0; i < 64; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

async function dispatch(request, env, respond) {
  const candidate = request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{1,128})$/)?.[1];
  if (!candidate || !sameSignature(await sign('reba:auth', candidate), await sign('reba:auth', env.ADMIN_PASSWORD))) {
    return respond({ error: 'invalid_key' }, 401);
  }
  if (!/^github_pat_[A-Za-z0-9_]+$/.test(env.GITHUB_TOKEN.trim())) {
    return respond({ error: 'github_token_format' }, 502);
  }
  const dispatchLimit = await env.DISPATCH_LIMIT.limit({ key: 'update.yml' });
  if (!dispatchLimit.success) return respond({ error: 'rate_limited' }, 429, { 'Retry-After': '60' });

  let result;
  try {
    result = await github('/actions/workflows/update.yml/dispatches', env, { ref: 'main' });
  } catch {
    return respond({ error: 'github_connection_error' }, 502);
  }
  if (result.status !== 200) {
    const errors = {
      401: 'github_token_invalid',
      403: 'github_access_denied',
      404: 'github_workflow_inaccessible',
      422: 'github_dispatch_rejected',
      429: 'github_rate_limited',
    };
    const error = errors[result.status] || 'github_dispatch_unconfirmed';
    return respond({ error, upstreamStatus: result.status }, 502);
  }
  const data = await result.json().catch(() => null);
  const id = data?.workflow_run_id;
  if (!Number.isSafeInteger(id) || id < 1) return respond({ error: 'github_reply_invalid' }, 502);

  const value = `${id}.${Date.now() + receiptLifetime}`;
  const signature = await sign(`reba:run:${value}`, receiptSecret(env));
  return respond({ state: 'queued', runId: id, receipt: `${value}.${signature}` }, 202);
}

async function status(request, env, respond) {
  const receipt = request.headers.get('Authorization')?.match(/^Bearer (([1-9]\d{0,15})\.(\d{13}))\.([a-f0-9]{64})$/);
  if (!receipt || Number(receipt[3]) <= Date.now() ||
      !sameSignature(receipt[4], await sign(`reba:run:${receipt[1]}`, receiptSecret(env)))) {
    return respond({ error: 'invalid_receipt' }, 401);
  }
  const result = await github(`/actions/runs/${receipt[2]}`, env);
  if (result.status === 404) return respond({ state: 'queued' }, 200);
  if (!result.ok) return respond({ error: 'status_unavailable' }, 502);
  const run = await result.json();
  if (run.status !== 'completed') {
    return respond({ state: run.status === 'in_progress' ? 'running' : 'queued' }, 200);
  }
  if (run.conclusion !== 'success') {
    return respond({ state: run.conclusion === 'cancelled' ? 'cancelled' : 'failed' }, 200);
  }
  const started = Date.parse(run.run_started_at);
  if (!Number.isFinite(started)) return respond({ error: 'status_unavailable' }, 502);
  const page = await fetch(`${publication}?verification=${Date.now()}`, {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(10000),
  });
  if (!page.ok) return respond({ error: 'status_unavailable' }, 502);
  const { ultimo_controllo_fip: checkedAt } = await page.json();
  return respond(Date.parse(checkedAt) >= started ? { state: 'published', checkedAt } : { state: 'publishing' }, 200);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const allowed = origin === siteOrigin || origin === url.origin;
    const respond = (body, code, headers) => json(body, code, allowed ? origin : null, headers);
    const method = { '/api/check': 'POST', '/api/status': 'GET' }[url.pathname];
    if (!method) return respond({ error: 'not_found' }, 404);
    if (origin && !allowed) return respond({ error: 'forbidden_origin' }, 403);
    if (request.method === 'OPTIONS') {
      if (!allowed || request.headers.get('Access-Control-Request-Method') !== method) {
        return respond({ error: 'forbidden_origin' }, 403);
      }
      return new Response(null, { status: 204, headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': method,
        'Access-Control-Allow-Headers': 'Authorization',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
      } });
    }
    if (request.method !== method) return respond({ error: 'method_not_allowed' }, 405, { Allow: method });
    if (!env.ADMIN_PASSWORD || !env.GITHUB_TOKEN || !env.RATE_LIMIT || !env.DISPATCH_LIMIT) return respond({ error: 'unavailable' }, 503);

    try {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const limit = await env.RATE_LIMIT.limit({ key: `${method}:${ip}` });
      if (!limit.success) return respond({ error: 'rate_limited' }, 429, { 'Retry-After': '60' });
      if (method === 'POST') return await dispatch(request, env, respond);
      return await status(request, env, respond);
    } catch {
      return respond({ error: method === 'POST' ? 'worker_dispatch_error' : 'status_unavailable' }, 502);
    }
  },
};
