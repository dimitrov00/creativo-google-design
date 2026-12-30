// The emulator does not validate the index manifest or require composites.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

const { indexes, fieldOverrides } = JSON.parse(
  readFileSync(
    new URL('../../../firestore.indexes.json', import.meta.url),
    'utf8',
  ),
);

it('keeps composite indexes out of all single-field overrides', () => {
  for (const override of fieldOverrides) {
    for (const index of override.indexes) {
      const field = override.collectionGroup + '.' + override.fieldPath;
      assert.equal(
        'fields' in index || 'collectionGroup' in index,
        false,
        field,
      );
      assert.ok(index.order || index.arrayConfig, field);
    }
  }
});

it('supports the desk inbox, published summaries and paged client wallet', () => {
  const has = (group, ...fields) => {
    const expected = fields.map((name) => ({
      fieldPath: name.replace(/^-/, ''),
      order: name.startsWith('-') ? 'DESCENDING' : 'ASCENDING',
    }));
    assert.ok(
      indexes.some(
        (row) =>
          row.collectionGroup === group &&
          row.queryScope === 'COLLECTION' &&
          row.fields.length === expected.length &&
          expected.every(
            (field, i) =>
              row.fields[i].fieldPath === field.fieldPath &&
              row.fields[i].order === field.order,
          ),
      ),
      [group, ...fields].join(' '),
    );
  };
  has('visitFeedback', 'leadUserId', '-updatedAtUtcMs', '__name__');
  has('visitFeedback', 'serviceId', 'feedbackStatus', '-workedAtUtcMs');
  has(
    'visitFeedback',
    'serviceId',
    'feedbackStatus',
    'barberId',
    '-workedAtUtcMs',
  );
  has(
    'prepaidVouchers',
    'issuedToCustomerId',
    'prepaidProduct',
    '-issuedAtUtcMs',
    '__name__',
  );
});
