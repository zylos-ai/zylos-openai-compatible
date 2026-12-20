import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const directory = () => path.join(process.env.ZYLOS_DIR || path.join(os.homedir(), 'zylos'), 'components/openai-compatible');

export function validateConfig(config) {
  const url = new URL(config.base_url);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('base_url must be an HTTP(S) API base URL');
  }
  if (typeof config.model !== 'string' || !config.model || typeof config.tts_model !== 'string' || !config.tts_model ||
      typeof config.voice !== 'string' || !config.voice || (config.api_key !== undefined && typeof config.api_key !== 'string')) {
    throw new Error('Configure model, tts_model, voice and optional api_key');
  }
  return { ...config, base_url: url.href.replace(/\/+$/, '') };
}

export function loadConfig() {
  return JSON.parse(fs.readFileSync(path.join(directory(), 'config.json'), 'utf8'));
}
