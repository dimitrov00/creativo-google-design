import assert from 'node:assert/strict';
import test from 'node:test';
import { candidateIssues, policyIssues } from './candidate.mjs';

const page = {
  sections: { contact: { title: 'Contact', body: 'See [privacy](/privacy).' } },
};
const legal = { terms: page, privacy: page };
const input = {
  dist: 'fake',
  projectId: 'candidate-shop',
  scripts: [{ path: 'main.js', text: 'const id="candidate-shop"' }],
  catalogue: { bg: { legal }, en: { legal } },
};

test('offline candidate uses both catalogues and the built project identity', () => {
  assert.deepEqual(candidateIssues(input), []);
  for (const projectId of ['', 'demo-test', 'wrong-shop']) {
    assert.ok(candidateIssues({ ...input, projectId }).length);
  }
  assert.ok(
    candidateIssues({
      ...input,
      scripts: [...input.scripts, { path: 'other.js', text: 'REPLACE_ME' }],
    }).length,
  );
  assert.deepEqual(
    candidateIssues({
      ...input,
      projectId: '',
      scripts: [{ path: 'main.js', text: 'REPLACE_ME' }],
    }).slice(0, 1),
    ['main.js still carries a placeholder web configuration.'],
  );
  assert.equal(
    candidateIssues({ ...input, catalogue: { bg: { legal } } }).length,
    2,
  );
});

test('rejects a draft or unresolved policy even beside a valid link', () => {
  const terms = {
    sections: {
      provider: { title: 'Company', body: '**[ЕИК]** [Privacy](/privacy)' },
      omitted: { title: 'Missing', body: ' ' },
    },
  };
  assert.deepEqual(policyIssues('bg', { ...legal, draft: {}, terms }), [
    'bg still includes the draft notice',
    'bg terms.provider needs review',
    'bg terms.omitted needs review',
  ]);
});
