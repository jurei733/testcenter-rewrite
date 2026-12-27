// Read the identity from the image. Never pass the expected values into
// the container under test: that would make an old image look current.
export function readImageBuild({ Id, Config }, expected = {}) {
  if (!/^sha256:[0-9a-f]{64}$/.test(Id) || !Array.isArray(Config?.Env)) {
    throw new Error('Invalid Docker image inspection result.');
  }
  const read = key => {
    const matching = Config.Env.filter(item => item.startsWith(key + '='));
    const value = matching[0]?.slice(key.length + 1);
    if (matching.length !== 1 || !value?.trim() || /[\r\n]/.test(value)) {
      throw new Error('Missing or ambiguous Docker image setting ' + key + '.');
    }
    if (expected[key] && expected[key] !== value) {
      throw new Error('Docker image does not match the requested ' + key + '.');
    }
    return value;
  };
  return { id: Id, commit: read('APP_BUILD_SHA'), timestamp: read('APP_BUILD_TIMESTAMP') };
}

export function verifyMigrations(rows, version) {
  if (!Array.isArray(rows) || rows.length !== version ||
      rows.some((row, i) => row.version !== i + 1 || !row.name || !row.applied_at)) {
    throw new Error('Incomplete SQLite migration history in the runtime image.');
  }
}
