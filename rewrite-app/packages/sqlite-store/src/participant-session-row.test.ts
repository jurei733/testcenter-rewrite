import assert from "node:assert/strict";
import test from "node:test";
import { mapParticipantSession } from "../../store-shared/src/participant-session.js";

test("a participant session preserves empty login fields and distinguishes missing release columns", () => {
  assert.equal(mapParticipantSession(undefined), null);
  const sparse = mapParticipantSession({ original_login_key: null, original_name_suffix: undefined });
  assert.ok(sparse);
  assert.equal(Object.hasOwn(sparse, "originalLoginKey"), false);
  assert.equal(Object.hasOwn(sparse, "originalNameSuffix"), false);
  assert.equal(sparse.contentReleaseId, "undefined");
  const session = mapParticipantSession({
    participant_session_id: 7, content_release_id: null, original_name_suffix: "", original_login_key: "login"
  });
  assert.equal(session?.participantSessionId, "7");
  assert.equal(session?.contentReleaseId, null);
  assert.equal(session?.originalNameSuffix, "");
  assert.equal(session?.originalLoginKey, "login");
});
