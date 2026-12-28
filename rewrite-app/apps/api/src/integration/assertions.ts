import assert from "node:assert/strict";

export const assertPostgresLocationRedacted = (
  label: string,
  location: string | null
): void => {
  if (!location || !/^postgres(?:ql)?:\/\//.test(location)) {
    return;
  }

  const source = process.env.FIRST_SLICE_POSTGRES_URL;
  if (!source) {
    return;
  }

  const sourceUrl = new URL(source);
  const redactedUrl = new URL(location);

  if (sourceUrl.username) {
    assert.equal(redactedUrl.username, "REDACTED", `${label} must redact username.`);
  }

  if (sourceUrl.password) {
    assert.equal(redactedUrl.password, "REDACTED", `${label} must redact password.`);
  }
};

export const assertSecurityHeaders = (response: Response): void => {
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal(
    response.headers.get("permissions-policy"),
    "camera=(self), geolocation=(), microphone=()"
  );
};
