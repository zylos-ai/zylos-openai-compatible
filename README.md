# Zylos OpenAI-compatible speech provider

A host component that bridges Zylos speech provider protocol v1 to an
OpenAI-compatible backend exposing the audio transcription and speech synthesis
endpoints. The backend must support the provider's declared audio formats.

## Configuration

Install the component with `zylos add openai-compatible`. Provide the API base
URL, default transcription model, synthesis model and voice. Enter the upstream API key at the installation prompt. Leave it blank
if the backend does not require authentication.

| Field | Purpose |
|---|---|
| base_url | Upstream API base, including its version prefix if required |
| model | Default transcription model |
| tts_model | Default synthesis model |
| voice | Default synthesis voice |
| api_key | Optional upstream credential |

The configure hook stores values in the component's private configuration.
The service listens on `127.0.0.1:3110`; Core calls it as a local provider.
It supports batch transcription and synthesis. Core handles streaming
emulation. Use `zylos provider list` to inspect registration and select
a default separately for STT and TTS.

## Development verification

Run `npm test` in an isolated test environment. Tests use a fake loopback
upstream and do not need a vendor credential.
