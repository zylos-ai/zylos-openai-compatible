import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createProvider } from './provider.js';

const root = process.env.ZYLOS_DIR || path.join(os.homedir(), 'zylos');
const config = JSON.parse(fs.readFileSync(path.join(root, 'components/openai-compatible/config.json'), 'utf8'));
const server = createProvider(config);
server.listen(3110, '127.0.0.1', () => console.log('OpenAI-compatible speech provider listening on loopback'));
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.closeAllConnections();
    server.close();
  });
}
