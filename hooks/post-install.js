import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateConfig } from '../src/provider.js';

const root = process.env.ZYLOS_DIR || path.join(os.homedir(), 'zylos');
const directory = path.join(root, 'components/openai-compatible');
validateConfig(JSON.parse(fs.readFileSync(path.join(directory, 'config.json'), 'utf8')));
fs.mkdirSync(path.join(directory, 'logs'), { recursive: true });
