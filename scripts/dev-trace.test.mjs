import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const stub = `
  const [script, fixtures, mx, ...args] = process.argv.slice(1);
  process.argv = [process.execPath, script, ...args];
  require('node:dns/promises').resolveMx = async () => JSON.parse(mx);
  require('node:module').syncBuiltinESMExports();
  const responses = JSON.parse(fixtures);
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    const key = url.hostname === 'api.github.com' ? url.pathname : url.hostname;
    if (!(key in responses)) {
      console.error('Unexpected request: ' + key);
      throw new Error('Unexpected request');
    }
    const [status, body] = responses[key];
    return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
  };
  import(require('node:url').pathToFileURL(script));
`;

function runTrace(args, { responses, env, mx = [{ exchange: 'mx.example.invalid', priority: 0 }] } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dev-trace-test-'));
  try {
    const script = join(root, 'dev-trace.mjs');
    copyFileSync(new URL('./dev-trace.mjs', import.meta.url), script);
    const fixtures = JSON.stringify({
      'www.gravatar.com': [404, {}],
      'example.invalid': [404, {}],
      '/search/users': [200, { items: [] }],
      ...responses,
    });
    const result = spawnSync(process.execPath, ['-e', stub, script, fixtures, JSON.stringify(mx), 'fixture@example.invalid', ...args], {
      encoding: 'utf8',
      env: { SystemRoot: process.env.SystemRoot || '', ...env },
      timeout: 5000,
    });
    assert.ifError(result.error);
    assert.equal(result.stderr, '');
    assert.equal(result.status, 0);
    return JSON.parse(result.stdout);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('records GitHub search and profile HTTP failures without stopping the trace', () => {
  for (const responses of [
    { '/search/users': [503, { message: 'unavailable' }] },
    { '/search/users': [200, { items: [{ login: 'fixture' }] }], '/users/fixture': [503, { message: 'unavailable' }] },
  ]) {
    const { meta, profile } = runTrace(['--max-depth', '2'], { responses });
    assert.deepEqual(meta.errors, ['github: HTTP 503']);
    assert.deepEqual(meta.depths_run, [0, 1, 2]);
    assert.deepEqual(profile, {});
    assert.equal(meta.match_status, 'unverified_candidates');
  }
});

test('keeps GitHub rate limits separate from other HTTP failures', () => {
  const found = { '/search/users': [200, { items: [{ login: 'fixture' }] }] };
  for (const status of [403, 429]) {
    for (const responses of [
      { '/search/users': [status, {}] },
      { ...found, '/users/fixture': [status, { message: 'rate limited' }] },
    ]) {
      const { meta, profile } = runTrace(['--max-depth', '2'], { responses });
      assert.deepEqual(meta.rate_limited, ['github']);
      assert.equal(meta.errors, undefined);
      assert.deepEqual(meta.depths_run, [0, 1, 2]);
      assert.deepEqual(profile, {});
      assert.equal(meta.match_status, 'unverified_candidates');
    }
  }
});

test('reports a missing SixtyFour key only when --deep is requested', () => {
  const { meta } = runTrace(['--max-depth', '0', '--deep'], { env: { DEV_TRACE_ALLOW_DEEP: '1' } });
  assert.deepEqual(meta.errors, ['sixtyfour: skipped, SIXTYFOUR_API_KEY is not set']);
  assert.deepEqual(meta.depths_run, [0]);

  const standard = runTrace([]).meta;
  assert.equal(standard.errors, undefined);
  assert.deepEqual(standard.depths_run, [0, 1, 2]);
  assert.equal(standard.sixtyfour_confidence, undefined);
});

test('a SixtyFour key still requires acceptance before any request', () => {
  const { meta } = runTrace(['--max-depth', '0', '--deep'], { env: { SIXTYFOUR_API_KEY: 'fixture' } });
  assert.match(meta.errors[0], /needs acceptance/);
  assert.deepEqual(meta.depths_run, [0]);
});

test('an accepted SixtyFour run makes no request when the domain has no MX record', () => {
  const { meta } = runTrace(['--max-depth', '0', '--deep'], {
    env: { SIXTYFOUR_API_KEY: 'fixture', DEV_TRACE_ALLOW_DEEP: '1' },
    mx: [],
  });
  assert.deepEqual(meta.errors, ['sixtyfour: skipped, email is disposable or has no MX']);
});

test('DEV_TRACE_MAX_DEPTH caps the waterfall and --max-depth overrides it', () => {
  const env = { DEV_TRACE_MAX_DEPTH: '1' };
  assert.deepEqual(runTrace([], { env }).meta.depths_run, [0, 1]);
  assert.deepEqual(runTrace(['--max-depth', '2'], { env }).meta.depths_run, [0, 1, 2]);
});
