import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker.mjs';

const origin = 'https://veyra-star.github.io';
const base = 'https://reba.example';
const admin = 'local-test-key';
const token = 'github_pat_local_test_token';

function limiter(maximum) {
  const counts = new Map();
  return {
    async limit({ key }) {
      const count = (counts.get(key) || 0) + 1;
      counts.set(key, count);
      return { success: count <= maximum };
    },
  };
}

function fixture() {
  const env = { ADMIN_PASSWORD: admin, GITHUB_TOKEN: token, RATE_LIMIT: limiter(10), DISPATCH_LIMIT: limiter(1) };
  return {
    env,
    send(path, options) {
      return worker.fetch(new Request(base + path, options), env);
    },
    start(key, ip = '192.0.2.1') {
      return this.send('/api/check', {
        method: 'POST',
        headers: { Origin: origin, 'CF-Connecting-IP': ip, Authorization: 'Bearer ' + key },
      });
    },
    status(receipt) {
      return this.send('/api/status', { headers: { Origin: origin, Authorization: 'Bearer ' + receipt } });
    },
  };
}

test('rejects other origins and permits the Pages authorization preflight', async () => {
  const { send } = fixture();
  const response = await send('/api/check', { method: 'POST', headers: { Origin: 'https://other.example' } });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
  const preflight = await send('/api/check', {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Authorization');
});

test('checks the secret and limits attempts before contacting GitHub', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('unexpected call');
  });
  const api = fixture();
  assert.equal((await api.send('/api/check')).status, 405);
  assert.equal((await api.send('/api/check', { method: 'POST' })).status, 401);
  for (let i = 0; i < 10; i++) assert.equal((await api.start('wrong')).status, 401);
  const limited = await api.start(admin);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Retry-After'), '60');
  delete api.env.GITHUB_TOKEN;
  assert.equal((await api.start(admin, '192.0.2.2')).status, 503);
  assert.equal(upstream.mock.callCount(), 0);
});

test('tracks the exact dispatched run until current data reaches Pages', async t => {
  let run = { status: 'in_progress' };
  const started = '2026-11-30T10:00:00Z';
  let checkedAt = '2026-11-30T09:59:59Z';
  const upstream = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/actions/workflows/update.yml/dispatches')) {
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'manual');
      assert.equal(options.headers.Authorization, 'Bearer ' + token);
      assert.equal(options.headers['X-GitHub-Api-Version'], '2026-03-10');
      assert.deepEqual(JSON.parse(options.body), { ref: 'main' });
      return Response.json({ workflow_run_id: 123 });
    }
    if (url.endsWith('/actions/runs/123')) return Response.json(run);
    assert.match(url, /^https:\/\/veyra-star.github.io\/reba-u13\/data\/campionato.json\?verification=/);
    assert.equal(options.headers.Authorization, undefined);
    return Response.json({ ultimo_controllo_fip: checkedAt });
  });
  const api = fixture();
  const dispatch = await api.start(admin);
  assert.equal(dispatch.status, 202);
  const { receipt, state, runId } = await dispatch.json();
  assert.equal(state, 'queued');
  assert.equal(runId, 123);
  assert.equal((await api.start(admin, '192.0.2.2')).status, 429);
  assert.equal((await api.status(receipt.replace(/^123/, '124'))).status, 401);
  assert.equal(upstream.mock.callCount(), 1);
  const stateOf = async () => (await (await api.status(receipt)).json()).state;
  assert.equal(await stateOf(), 'running');
  run = { status: 'completed', conclusion: 'cancelled' };
  assert.equal(await stateOf(), 'cancelled');
  run = { status: 'completed', conclusion: 'failure' };
  assert.equal(await stateOf(), 'failed');
  run = { status: 'completed', conclusion: 'success', run_started_at: started };
  assert.equal(await stateOf(), 'publishing');
  checkedAt = '2026-11-30T10:00:30Z';
  assert.deepEqual(await (await api.status(receipt)).json(), { state: 'published', checkedAt });
});

test('reports GitHub token and permission errors only to an authorized caller', async t => {
  let upstreamStatus = 401;
  const upstream = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ message: 'Upstream details' }, { status: upstreamStatus }));
  const unauthorized = await fixture().start('wrong');
  assert.deepEqual(await unauthorized.json(), { error: 'invalid_key' });
  assert.equal(upstream.mock.callCount(), 0);

  const invalid = await fixture().start(admin);
  assert.equal(invalid.status, 502);
  assert.deepEqual(await invalid.json(), { error: 'github_token_invalid', upstreamStatus: 401 });

  upstreamStatus = 403;
  const denied = await fixture().start(admin);
  assert.equal(denied.status, 502);
  assert.deepEqual(await denied.json(), { error: 'github_access_denied', upstreamStatus: 403 });
});

test('identifies malformed token values and upstream connection failures', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Network failure');
  });
  const api = fixture();
  api.env.GITHUB_TOKEN = 'local-key-instead-of-a-token';
  assert.deepEqual(await (await api.start(admin)).json(), { error: 'github_token_format' });
  assert.equal(upstream.mock.callCount(), 0);

  api.env.GITHUB_TOKEN = '  ' + token + '\n';
  assert.deepEqual(await (await api.start(admin)).json(), { error: 'github_connection_error' });
  assert.equal(upstream.mock.calls[0].arguments[1].headers.Authorization, 'Bearer ' + token);
});
