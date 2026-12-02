import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const MAX_APT_MIRROR_PROFILE_BYTES = 16384;

const archiveProfiles = [
  [
    'https://archive.ubuntu.com/ubuntu/',
    'https://security.ubuntu.com/ubuntu/',
    'http://azure.archive.ubuntu.com/ubuntu/'
  ],
  [
    'https://archive.ubuntu.com/ubuntu/',
    'https://security.ubuntu.com/ubuntu/',
    'http://us-east-2.ec2.archive.ubuntu.com/ubuntu/'
  ],
  [
    'https://archive.ubuntu.com/ubuntu/',
    'https://security.ubuntu.com/ubuntu/',
    'http://us-west-2.ec2.archive.ubuntu.com/ubuntu/'
  ],
  [
    'https://archive.ubuntu.com/ubuntu/',
    'https://security.ubuntu.com/ubuntu/',
    'http://us-east-1.ec2.archive.ubuntu.com/ubuntu/'
  ]
];

// Ubuntu x64 runner-images tag ubuntu24/20261122.23 emits these two entries
// when the base sources lack a recognized cloud mirror.
const officialBaseProfile = [
  ['https://archive.ubuntu.com/ubuntu/', 'priority:2'],
  ['https://security.ubuntu.com/ubuntu/', 'priority:3']
];

const mirrorRows = source => source.split(/\r?\n/)
  .filter(line => line.trim() && !line.trimStart().startsWith('#'))
  .map(line => line.trim().split(/\s+/));

// Accept the complete observed cloud profiles and the published base profile.
// Keep every existing archive identity and all APT signature/transport checks.
export function preferOfficialUbuntuArchive(source) {
  const entries = mirrorRows(source);
  if (entries.length === officialBaseProfile.length && officialBaseProfile.every(([uri, priority]) =>
    entries.some(row => row.length === 2 && row[0] === uri && row[1] === priority))) {
    return officialBaseProfile.map(row => row.join('\t') + '\n').join('');
  }
  const mirrors = archiveProfiles.find(profile => entries.every(row => profile.includes(row[0])));
  if (!mirrors || entries.length !== mirrors.length || new Set(entries.map(row => row[0])).size !== mirrors.length ||
      entries.some(row => !mirrors.includes(row[0]) || row.length !== 2 || !/^priority:[1-3]$/.test(row[1]))) {
    throw Error('Unexpected runner APT mirror profile; no package source was changed.');
  }
  return mirrors.map((uri, i) => `${uri}\tpriority:${i + 1}\n`).join('');
}

/** Record public mirror identities without copying credentials, source options or proxy settings. */
export function publicRejectedMirrorProfile(source) {
  assert.equal(typeof source, 'string');
  const bytes = Buffer.byteLength(source);
  assert.ok(bytes <= MAX_APT_MIRROR_PROFILE_BYTES);
  const sha256 = value => createHash('sha256').update(value).digest('hex');
  const rows = mirrorRows(source).map(([transport, ...options]) => {
    let uri;
    try {
      const parsed = new URL(transport);
      const publicHost = parsed.hostname === 'archive.ubuntu.com' || parsed.hostname === 'security.ubuntu.com' ||
        parsed.hostname === 'ports.ubuntu.com' || parsed.hostname.endsWith('.archive.ubuntu.com');
      if (publicHost && ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password &&
        !parsed.port && !parsed.search && !parsed.hash && /^\/ubuntu\/?$/.test(parsed.pathname)) uri = transport;
    } catch { /* A non-public or malformed transport is represented only by its digest. */ }
    return {
      ...(uri ? {uri} : {redactedTransport: true, transportSha256: sha256(transport)}),
      options: options.map(option => /^(priority|weight):[0-9]{1,5}$/.test(option)
        ? {value: option} : {redacted: true, sha256: sha256(option)})
    };
  });
  return {sourceSha256: sha256(source), bytes, rows, changesMade: false};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.stdout.write(preferOfficialUbuntuArchive(readFileSync('/etc/apt/apt-mirrors.txt', 'utf8'))); }
  catch { console.error('Runner APT mirror preference could not be prepared.'); process.exitCode = 1; }
}
