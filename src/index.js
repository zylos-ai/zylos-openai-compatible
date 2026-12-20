import { loadConfig } from './lib/config.js';
import { createProvider } from './provider.js';

const config = loadConfig();
if (config.enabled === false) {
  console.log('OpenAI-compatible provider disabled in configuration');
  process.exit(0);
}
const server = createProvider(config);
server.listen(3110, '127.0.0.1', () => console.log('OpenAI-compatible speech provider listening on loopback'));
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.closeAllConnections();
    server.close();
  });
}
