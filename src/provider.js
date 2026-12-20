import http from 'node:http';

const formats = new Map([
  ['audio/wav', 'wav'], ['audio/ogg', 'ogg'], ['audio/webm', 'webm'],
  ['audio/mp4', 'mp4'], ['audio/mpeg', 'mp3'],
]);
const outputFormats = new Map([['wav', 'audio/wav'], ['mp3', 'audio/mpeg']]);
const errors = {
  invalid_request: [400, false], unsupported_format: [415, false],
  input_too_long: [413, false], rate_limited: [429, true], quota_exceeded: [429, false],
  provider_auth_failed: [502, false], provider_error: [502, true],
};
class ProviderError extends Error {
  constructor(code, message = code) { super(message); this.code = code; }
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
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

async function readBody(req, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length <= limit) chunks.push(chunk);
  }
  if (length > limit) throw new ProviderError('input_too_long');
  if (!length) throw new ProviderError('invalid_request');
  return Buffer.concat(chunks);
}

function options(raw) {
  if (raw === undefined) return {};
  if (!object(raw)) throw new ProviderError('invalid_request');
  return raw;
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function upstream(config, endpoint, body, contentType, signal) {
  let response;
  try {
    response = await fetch(config.base_url + endpoint, {
      method: 'POST', body, redirect: 'error',
      headers: { ...(config.api_key && { Authorization: 'Bearer ' + config.api_key }), ...(contentType && { 'Content-Type': contentType }) },
      signal: AbortSignal.any([signal, AbortSignal.timeout(115_000)]),
    });
  } catch { throw new ProviderError('provider_error', 'Upstream connection failed'); }
  if (response.ok) return response;
  const status = response.status;
  const data = await response.json().catch(() => null);
  const code = data?.error?.code;
  if (status === 401 || status === 403) throw new ProviderError('provider_auth_failed');
  if (status === 429) throw new ProviderError(code === 'insufficient_quota' ? 'quota_exceeded' : 'rate_limited');
  if (status === 413) throw new ProviderError('input_too_long');
  if (status === 415) throw new ProviderError('unsupported_format');
  if (status === 400 || status === 422) throw new ProviderError('invalid_request', 'Upstream rejected the request');
  throw new ProviderError('provider_error', 'Upstream returned HTTP ' + status);
}

async function transcribe(req, res, url, config, signal) {
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!formats.has(mime)) throw new ProviderError('unsupported_format');
  const audio = await readBody(req, 20 * 1024 * 1024);
  let extra;
  try { extra = options(url.searchParams.has('provider_options') ? JSON.parse(url.searchParams.get('provider_options')) : undefined); }
  catch { throw new ProviderError('invalid_request'); }
  const multipart = new FormData();
  for (const [name, value] of Object.entries(extra)) {
    if (!['file', 'model', 'language', 'response_format', 'stream'].includes(name) && ['string', 'boolean', 'number'].includes(typeof value)) {
      multipart.append(name, String(value));
    }
  }
  multipart.set('file', new Blob([audio], { type: mime }), 'audio.' + formats.get(mime));
  multipart.set('model', url.searchParams.get('model') || config.model);
  if (url.searchParams.has('language')) multipart.set('language', url.searchParams.get('language'));
  const timestamps = url.searchParams.get('timestamps');
  if (timestamps !== null && !['true', 'false'].includes(timestamps)) throw new ProviderError('invalid_request');
  multipart.set('response_format', 'json');
  const response = await upstream(config, '/audio/transcriptions', multipart, undefined, signal);
  const payload = await response.json();
  if (typeof payload?.text !== 'string') throw new ProviderError('provider_error', 'Invalid transcription response');
  const warnings = timestamps === 'true' ? [{ code: 'unsupported_option', field: 'timestamps' }] : [];
  json(res, 200, { text: payload.text, ...(typeof payload.language === 'string' && { language: payload.language }), warnings });
}

async function synthesize(req, res, config, signal) {
  let body;
  try { body = JSON.parse(await readBody(req, 64 * 1024)); }
  catch (error) { if (error instanceof ProviderError) throw error; throw new ProviderError('invalid_request'); }
  if (!object(body) || typeof body.text !== 'string' || !body.text.length || (body.stream !== undefined && body.stream !== false)) {
    throw new ProviderError('invalid_request');
  }
  if ([...body.text].length > 4096) throw new ProviderError('input_too_long');
  const format = body.format ?? 'wav';
  if (!outputFormats.has(format)) throw new ProviderError('unsupported_format');
  if (body.speed !== undefined && (typeof body.speed !== 'number' || !Number.isFinite(body.speed) || body.speed <= 0)) throw new ProviderError('invalid_request');
  for (const name of ['voice', 'language', 'instructions']) {
    if (body[name] !== undefined && typeof body[name] !== 'string') throw new ProviderError('invalid_request');
  }
  const extra = options(body.provider_options);
  const request = { ...extra, model: config.tts_model, input: body.text,
    voice: body.voice ?? config.voice, response_format: format, speed: body.speed ?? 1 };
  delete request.stream;
  delete request.stream_format;
  delete request.instructions;
  delete request.language;
  const warnings = ['language', 'instructions'].filter(field => body[field] !== undefined)
    .map(field => ({ code: 'unsupported_option', field }));
  const response = await upstream(config, '/audio/speech', JSON.stringify(request), 'application/json', signal);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || !response.headers.get('content-type')?.startsWith('audio/')) throw new ProviderError('provider_error', 'Invalid synthesis response');
  res.writeHead(200, { 'content-type': outputFormats.get(format), 'cache-control': 'no-store',
    ...(warnings.length && { 'X-Zylos-Warnings': JSON.stringify(warnings) }) });
  res.end(bytes);
}

export function createProvider(config) {
  config = validateConfig(config);
  return http.createServer(async (req, res) => {
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/v1/info') {
        json(res, 200, { protocol: 1, stt: {
          batch: true, stream: false, interim: false, endpointing: 'client',
          input_formats: [...formats.keys()], languages: [], max_seconds: 30, timestamps: false,
        }, tts: {
          batch: true, stream_output: false, output_formats: [...outputFormats.keys()],
          voices: [{ id: config.voice, languages: [] }], max_chars: 4096, instructions: false,
        } });
      } else if (req.method === 'POST' && url.pathname === '/v1/stt/transcribe') await transcribe(req, res, url, config, abort.signal);
      else if (req.method === 'POST' && url.pathname === '/v1/tts/synthesize') await synthesize(req, res, config, abort.signal);
      else json(res, 404, { error: { code: 'invalid_request', message: 'Unknown endpoint', recoverable: false } });
    } catch (error) {
      const code = error instanceof ProviderError ? error.code : 'provider_error';
      const [status, recoverable] = errors[code];
      if (!res.destroyed) json(res, status, { error: { code, message: error instanceof ProviderError ? error.message : code, recoverable } });
    }
  });
}
