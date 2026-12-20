// Run under a dedicated test user with temporary HOME, ZYLOS_DIR, a short
// TMPDIR and TZ=Asia/Singapore. All configuration writes stay in the fixture.
// Covers the configure hook's private storage contract. Run when configuration
// collection, validation or persistence changes. Skip for unrelated changes.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('configure stores private credentials, preserves omitted keys and rejects invalid configuration', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'speech-config-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const hook = fileURLToPath(new URL('../hooks/configure.js', import.meta.url));
  const configFile = path.join(root, 'components/openai-compatible/config.json');
  const configure = input => spawnSync(process.execPath, [hook], {
    input: JSON.stringify(input), encoding: 'utf8', timeout: 5000,
    env: { ZYLOS_DIR: root, HOME: root, PATH: process.env.PATH, TZ: 'Asia/Singapore' },
  });
  const values = {
    OPENAI_COMPATIBLE_BASE_URL: 'https://fixture.example/v1',
    OPENAI_COMPATIBLE_MODEL: 'speech-model',
    OPENAI_COMPATIBLE_TTS_MODEL: 'tts-model',
    OPENAI_COMPATIBLE_VOICE: 'voice-a',
  };
  const invalid = configure({ ...values, OPENAI_COMPATIBLE_BASE_URL: 'invalid' });
  assert.equal(invalid.error, undefined);
  assert.equal(invalid.status, 1);
  assert.equal(fs.existsSync(configFile), false);

  const initial = configure({ ...values, OPENAI_COMPATIBLE_API_KEY: 'fixture-key' });
  assert.equal(initial.status, 0, initial.stderr);
  assert.equal(fs.statSync(configFile).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(fs.readFileSync(configFile, 'utf8')), {
    enabled: true, base_url: values.OPENAI_COMPATIBLE_BASE_URL, model: values.OPENAI_COMPATIBLE_MODEL,
    tts_model: values.OPENAI_COMPATIBLE_TTS_MODEL, voice: values.OPENAI_COMPATIBLE_VOICE,
    api_key: 'fixture-key',
  });
  const updated = configure({ OPENAI_COMPATIBLE_VOICE: 'voice-b' });
  assert.equal(updated.status, 0, updated.stderr);
  const saved = fs.readFileSync(configFile, 'utf8');
  assert.equal(JSON.parse(saved).api_key, 'fixture-key');
  assert.equal(JSON.parse(saved).voice, 'voice-b');
  assert.equal(fs.statSync(configFile).mode & 0o777, 0o600);

  const rejected = configure({ OPENAI_COMPATIBLE_BASE_URL: 'invalid' });
  assert.equal(rejected.error, undefined);
  assert.equal(rejected.status, 1);
  assert.equal(fs.readFileSync(configFile, 'utf8'), saved);
});
