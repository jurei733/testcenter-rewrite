import { readFile } from 'node:fs/promises';
import { createSystemCheckMediaServer, verifySystemCheckMediaIngress } from '../apps/api/dist/apps/api/src/system-check-media-ingress.js';
import { parseSystemCheckMedia } from '../apps/api/dist/apps/api/src/system-check-media.js';

const config = parseSystemCheckMedia(process.env.FIRST_SLICE_SYSTEM_CHECK_MEDIA);
if (!config) throw new Error('Set FIRST_SLICE_SYSTEM_CHECK_MEDIA.');

if (process.argv[2] === '--verify-ingress' && process.argv.length === 3) {
  await verifySystemCheckMediaIngress(config);
  console.log('Systemcheck media HTTPS ingress and Player verified.');
} else if (process.argv.length === 2) {
  const file = process.env.SYSTEM_CHECK_MEDIA_PLAYER_FILE;
  const cert = process.env.SYSTEM_CHECK_MEDIA_TLS_CERT_FILE;
  const key = process.env.SYSTEM_CHECK_MEDIA_TLS_KEY_FILE;
  const port = Number(process.env.SYSTEM_CHECK_MEDIA_PORT ?? '4311');
  const bind = process.env.SYSTEM_CHECK_MEDIA_BIND ?? '127.0.0.1';
  if (!file || !cert || !key || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Set SYSTEM_CHECK_MEDIA_PLAYER_FILE, SYSTEM_CHECK_MEDIA_TLS_CERT_FILE, SYSTEM_CHECK_MEDIA_TLS_KEY_FILE and a valid SYSTEM_CHECK_MEDIA_PORT.');
  }
  const [artifact, certificate, privateKey] = await Promise.all([readFile(file), readFile(cert), readFile(key)]);
  createSystemCheckMediaServer(config, artifact, { cert: certificate, key: privateKey }).listen(port, bind);
} else {
  throw new Error('Usage: serve-system-check-media.mjs [--verify-ingress]');
}
