import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { promises as dns } from 'node:dns';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { getCACertificates, setDefaultCACertificates } from 'node:tls';

export const appHost = 'app.example.com';
export const mediaHost = 'player.example.net';
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export async function loopbackPort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

export async function ownedTls(directory, hostname) {
  const keyFile = join(directory, `${hostname}.key`);
  const certFile = join(directory, `${hostname}.crt`);
  const configFile = join(directory, `${hostname}.cnf`);
  await writeFile(configFile, `[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=tls\n[dn]\nCN=${hostname}\n[tls]\nsubjectAltName=DNS:${hostname}\n`);
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-config', configFile,
    '-keyout', keyFile, '-out', certFile], {stdio: 'ignore'});
  const tls = { key: await readFile(keyFile), cert: await readFile(certFile) };
  const spki = new X509Certificate(tls.cert).publicKey.export({ type: 'spki', format: 'der' });
  const pin = digest(spki);
  return { ...tls, pin, pinBase64: Buffer.from(pin, 'hex').toString('base64') };
}

export async function prepareOwnedBrowserTls(directory) {
  const [appTls, mediaTls] = await Promise.all([ownedTls(directory, appHost), ownedTls(directory, mediaHost)]);
  const lookup = dns.lookup;
  const authorities = getCACertificates('default');
  // Scope name resolution and trust to the synthetic media fixture in this process.
  dns.lookup = async (hostname, options) => hostname === mediaHost
    ? [{ address: '127.0.0.1', family: 4 }] : lookup(hostname, options);
  setDefaultCACertificates([...authorities, mediaTls.cert.toString()]);
  return {
    appTls, mediaTls,
    chromeArgs: [
      '--no-proxy-server',
      `--host-resolver-rules=MAP ${appHost} 127.0.0.1,MAP ${mediaHost} 127.0.0.1`,
      `--ignore-certificate-errors-spki-list=${appTls.pinBase64},${mediaTls.pinBase64}`
    ],
    restore() {
      dns.lookup = lookup;
      setDefaultCACertificates(authorities);
    }
  };
}
