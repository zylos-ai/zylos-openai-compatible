---
name: openai-compatible
version: 0.1.1
description: >
  Batch speech provider for OpenAI-compatible audio endpoints. Use when
  configuring or troubleshooting speech transcription and synthesis through Zylos.
type: provider
provides:
  protocol: 1
  target: 127.0.0.1:3110
  capabilities: [stt, tts]
lifecycle:
  npm: false
  service:
    type: pm2
    name: zylos-openai-compatible
    entry: src/index.js
  data_dir: ~/zylos/components/openai-compatible
  hooks:
    configure: hooks/configure.js
    post-install: hooks/post-install.js
    pre-upgrade: hooks/pre-upgrade.js
    post-upgrade: hooks/post-upgrade.js
  preserve:
    - config.json
upgrade:
  repo: zylos-ai/zylos-openai-compatible
  branch: main
config:
  required:
    - name: OPENAI_COMPATIBLE_BASE_URL
      description: OpenAI-compatible API base URL including /v1 if needed
    - name: OPENAI_COMPATIBLE_MODEL
      description: Default transcription model
    - name: OPENAI_COMPATIBLE_TTS_MODEL
      description: Default speech synthesis model
    - name: OPENAI_COMPATIBLE_VOICE
      description: Default voice
    - name: OPENAI_COMPATIBLE_API_KEY
      description: Upstream API key (leave blank if authentication is not required)
      sensitive: true
dependencies: []
---

# OpenAI-compatible speech provider

Use `zylos provider list` to inspect the registered speech capabilities.
Use `zylos provider default stt openai-compatible` or
`zylos provider default tts openai-compatible` to select it.

To change configuration, pass a JSON object through stdin to the component's
`hooks/configure.js` using the keys in `config.required`. Restart the service
with `pm2 restart zylos-openai-compatible` after applying the configuration.

For `provider_auth_failed`, check the upstream API key. For
`provider_unreachable`, check whether the provider service is running and
reachable. Use `zylos provider list` to inspect registration and runtime status.
