import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateConfig } from '../src/provider.js';

const root = process.env.ZYLOS_DIR || path.join(os.homedir(), 'zylos');
const directory = path.join(root, 'components/openai-compatible');
const configPath = path.join(directory, 'config.json');
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const collected = JSON.parse(raw);
let config = {};
try { config = JSON.parse(fs.readFileSync(configPath, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
for (const key of ['base_url', 'api_key', 'model', 'tts_model', 'voice']) {
  const name = 'OPENAI_COMPATIBLE_' + key.toUpperCase();
  if (Object.hasOwn(collected, name) && typeof collected[name] === 'string') config[key] = collected[name];
}
config = validateConfig(config);
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
const temporary = configPath + '.' + process.pid + '.tmp';
fs.writeFileSync(temporary, JSON.stringify(config, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
fs.renameSync(temporary, configPath);
