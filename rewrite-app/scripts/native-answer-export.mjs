import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

// The fixture contains no multiline fields. Semicolons and doubled quotes inside
// quoted cells are data. Parse the wire format independently of the CSV writer.
function parseRows(text) {
  function cells(line) {
    const values = [];
    const cell = /(?:"((?:[^"]|"")*)")?(;|$)/y;
    do {
      const match = cell.exec(line);
      assert.ok(match, 'Malformed IQB CSV field');
      values.push(match[1]?.replaceAll('""', '"') ?? null);
      if (!match[2]) return values;
    } while (true);
  }
  const [header, ...lines] = text.trimEnd().split(/\r?\n/).map(cells);
  assert.deepEqual(header, ['groupname', 'loginname', 'code', 'bookletname',
    'unitname', 'originalUnitId', 'responses', 'laststate']);
  return lines.map(values => {
    assert.equal(values.length, header.length);
    const row = Object.fromEntries(header.map((key, index) => [key, values[index]]));
    return {...row, responses: JSON.parse(row.responses)};
  });
}

function pseudonym({groupname, loginname, code, bookletname, unitname, originalUnitId}) {
  const identity = [groupname, loginname, code, bookletname, unitname, originalUnitId];
  return createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0, 24);
}

function keyed(rows) {
  const map = new Map(rows.map(row => [pseudonym(row), row]));
  assert.equal(map.size, rows.length, 'Duplicate export identity');
  return map;
}

export async function confirmedRows({base, group, workspaceId, token}) {
  const url = base + '/workspace/' + workspaceId + '/report/response?dataIds=' + encodeURIComponent(group);
  async function report(accept) {
    const response = await fetch(url, {headers: {Accept: accept, AuthToken: token}, signal: AbortSignal.timeout(20000)});
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('content-type').startsWith(accept));
    return response;
  }
  const [json, csv] = await Promise.all([report('application/json'), report('text/csv')]);
  const rows = keyed(await json.json());
  const other = keyed(parseRows(await csv.text()));
  assert.deepEqual([...rows.keys()].sort(), [...other.keys()].sort(), 'CSV/JSON identities');
  for (const [id, row] of rows) {
    assert.equal(row.groupname, group);
    assert.deepEqual(other.get(id), row, 'CSV/JSON state and response parts for ' + id);
  }
  return rows;
}

export function checkAnswer(row, expected) {
  const parts = row.responses.filter(part => part.id === 'answers');
  assert.equal(parts.length, 1, 'Expected one answers part');
  const [{content, ts, responseType}] = parts;
  assert.ok(Number.isFinite(ts) && responseType);
  const fields = JSON.parse(content).filter(item => item.id === 'required-text-field');
  assert.equal(fields.length, 1);
  assert.equal(fields[0].value, expected);
  assert.equal(fields[0].status, 'VALUE_CHANGED');
  return Object.fromEntries(row.responses.map(part => [part.id, part.content]));
}
