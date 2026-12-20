# OpenAI-compatible provider design

This host component listens at 127.0.0.1:3110 and implements speech provider
protocol v1. Core selects the provider and authorizes consumer requests.

| Core endpoint | Upstream mapping |
|---|---|
| GET /v1/info | Local batch capability metadata and configured voice |
| POST /v1/stt/transcribe | POST /audio/transcriptions, multipart file, model and language |
| POST /v1/tts/synthesize | POST /audio/speech, JSON text, model, voice and format |

Batch STT accepts WAV, OGG, WebM, MP4 and MPEG. Batch TTS returns WAV or MP3.
Core emulates STT WebSocket and TTS SSE streaming using the batch endpoints.
The provider reports unsupported standard options in protocol warnings.

| Upstream status | Provider error |
|---|---|
| 401/403 | provider_auth_failed |
| 429 with insufficient_quota | quota_exceeded |
| Other 429 | rate_limited |
| 400/422 | invalid_request |
| 413 | input_too_long |
| 415 | unsupported_format |
| Other upstream failures | provider_error |

The configure hook receives JSON through stdin and atomically writes private
mode-0600 config.json in ZYLOS_DIR/components/openai-compatible. The optional
API key is used in the upstream Authorization header only. The caller's
authorization headers and cookies are never forwarded. The pre-upgrade hook
backs up preserved configuration, and post-upgrade fills the enabled field
when absent. The service honors enabled at startup.
