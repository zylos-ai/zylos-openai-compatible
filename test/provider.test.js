// Run under a dedicated test user with temporary HOME, ZYLOS_DIR, a short
// TMPDIR and TZ=Asia/Singapore. Uses only loopback HTTP fixtures, with no
// environment-dependent configuration or file writes. Covers provider API
// conversion and credential boundaries. Run when provider routing, request
// or error formats change. Skip for unrelated changes.
import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createProvider } from '../src/provider.js';

async function fixture(t) {
  const calls = [];
  let failure = null;
  const upstream = http.createServer(async (req, res) => {
    const body = [];
    for await (const chunk of req) body.push(chunk);
    const data = Buffer.concat(body);
    calls.push({ path: req.url, headers: req.headers, data });
    if (failure) {
      res.writeHead(failure.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: failure.code } }));
    } else if (req.url.endsWith('/audio/transcriptions')) {
      res.end(JSON.stringify({ text: 'transcript' }));
    } else {
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      res.end('fixture audio');
    }
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const provider = createProvider({ base_url: 'http://127.0.0.1:' + upstream.address().port + '/v1',
    api_key: 'fixture-key', model: 'speech-model', tts_model: 'synthesis-model', voice: 'voice-a' });
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    for (const server of [provider, upstream]) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  });
  const request = (route, options = {}) => fetch('http://127.0.0.1:' + provider.address().port + '/v1' + route,
    { signal: AbortSignal.timeout(5000), ...options });
  return { request, calls, fail: value => { failure = value; } };
}

test('provider info and batch requests implement the declared protocol', async t => {
  const f = await fixture(t);
  const info = await (await f.request('/info')).json();
  assert.equal(info.protocol, 1);
  assert.equal(info.stt.batch, true);
  assert.equal(info.stt.stream, false);
  assert.equal(info.tts.batch, true);
  assert.equal(info.tts.stream_output, false);
  const stt = await f.request('/stt/transcribe?language=zh&provider_options=' + encodeURIComponent('{"temperature":0}'), {
    method: 'POST', headers: { 'Content-Type': 'audio/ogg', Authorization: 'Bearer caller-token', Cookie: 'fixture=1' },
    body: Buffer.from('fixture audio'),
  });
  assert.equal(stt.status, 200);
  assert.deepEqual(await stt.json(), { text: 'transcript', warnings: [] });
  const call = f.calls[0];
  assert.equal(call.path, '/v1/audio/transcriptions');
  assert.equal(call.headers.authorization, 'Bearer fixture-key');
  assert.equal(call.headers.cookie, undefined);
  const form = await new Response(call.data, { headers: { 'Content-Type': call.headers['content-type'] } }).formData();
  assert.equal(form.get('model'), 'speech-model');
  assert.equal(form.get('language'), 'zh');
  assert.equal(form.get('temperature'), '0');
  assert.equal(await form.get('file').text(), 'fixture audio');
  const tts = await f.request('/tts/synthesize', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'hello', provider_options: { foo: 1 } }) });
  assert.equal(tts.status, 200);
  assert.equal(await tts.text(), 'fixture audio');
  assert.deepEqual(JSON.parse(f.calls[1].data), {
    foo: 1, model: 'synthesis-model', input: 'hello', voice: 'voice-a', response_format: 'wav', speed: 1,
  });
});

test('provider errors map upstream auth, quota and rate limits to protocol errors', async t => {
  const f = await fixture(t);
  for (const [failure, status, code, recoverable] of [
    [{ status: 401 }, 502, 'provider_auth_failed', false],
    [{ status: 429, code: 'insufficient_quota' }, 429, 'quota_exceeded', false],
    [{ status: 429 }, 429, 'rate_limited', true],
  ]) {
    f.fail(failure);
    const result = await f.request('/tts/synthesize', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"text":"fixture"}',
    });
    assert.equal(result.status, status);
    const payload = await result.json();
    assert.equal(payload.error.code, code);
    assert.equal(payload.error.recoverable, recoverable);
  }
  const before = f.calls.length;
  const invalid = await f.request('/stt/transcribe', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'fixture' });
  assert.equal(invalid.status, 415);
  assert.equal(f.calls.length, before);
});


test('provider options cannot override protocol-controlled request fields', async t => {
  const f = await fixture(t);
  const sttOptions = { file: 'override', model: 'override', language: 'override', response_format: 'text', stream: true };
  const response = await f.request('/stt/transcribe?language=zh&provider_options=' + encodeURIComponent(JSON.stringify(sttOptions)), {
    method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: 'fixture audio',
  });
  assert.equal(response.status, 200);
  const call = f.calls[0];
  const form = await new Response(call.data, { headers: { 'Content-Type': call.headers['content-type'] } }).formData();
  assert.equal(await form.get('file').text(), 'fixture audio');
  assert.equal(form.get('model'), 'speech-model');
  assert.equal(form.get('language'), 'zh');
  assert.equal(form.get('response_format'), 'json');
  assert.equal(form.has('stream'), false);

  const tts = await f.request('/tts/synthesize', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'hello', provider_options: {
      model: 'override', input: 'override', voice: 'override', response_format: 'mp3', stream: true,
    } }),
  });
  assert.equal(tts.status, 200);
  assert.deepEqual(JSON.parse(f.calls[1].data), {
    model: 'synthesis-model', input: 'hello', voice: 'voice-a', response_format: 'wav', speed: 1,
  });
});
