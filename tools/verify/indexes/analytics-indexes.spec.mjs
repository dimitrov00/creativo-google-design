// The Firestore emulator accepts a missing index. Check the deployed shape
// here and verify the actual index and expiry state at project preflight.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

const { indexes, fieldOverrides } = JSON.parse(
  readFileSync(
    new URL('../../../firestore.indexes.json', import.meta.url),
    'utf8',
  ),
);

it('serves analytics day ranges by barber and shop date', () => {
  const days = indexes.filter((row) => row.collectionGroup === 'analyticsDays');
  assert.ok(
    days.some(
      (row) =>
        row.queryScope === 'COLLECTION' &&
        row.fields.length === 2 &&
        row.fields[0].fieldPath === 'barberId' &&
        row.fields[0].order === 'ASCENDING' &&
        row.fields[1].fieldPath === 'localDate' &&
        row.fields[1].order === 'ASCENDING',
    ),
  );
});

it('expires analytics days without indexing their timestamps or large arrays', () => {
  const days = fieldOverrides.filter(
    (row) => row.collectionGroup === 'analyticsDays',
  );
  for (const field of [
    'dayHourWorked',
    'dayHourRostered',
    'dayServices',
    'dayLocations',
    'purgeAt',
  ]) {
    const rule = days.find((row) => row.fieldPath === field);
    assert.deepEqual(rule?.indexes, [], field);
    if (field === 'purgeAt') assert.equal(rule?.ttl, true);
  }
});
