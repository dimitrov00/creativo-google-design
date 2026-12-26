import { expect, it } from 'vitest';
import { ClientIssueKind } from '@creativo/domains/customers/components';
import { errorIssue } from '@creativo/infrastructure/diagnostics';
import { lazyPortLoadError } from './lazy-port';

it('reads the cause of a LazyPortLoadError — a chunk failure is CHUNK_LOAD_FAILED, any other an UNCAUGHT_ERROR', () => {
  const chunk = errorIssue(
    lazyPortLoadError(
      'firebase-data',
      new TypeError('Importing a module script failed.'),
    ),
    false,
    null,
  );
  expect(chunk.clientIssueKind).toBe(ClientIssueKind.ChunkLoadFailed);
  expect(chunk.scrubbedMessage).toBe('Importing a module script failed.');

  const sdk = errorIssue(
    lazyPortLoadError('firebase-data', new Error('failed-precondition')),
    false,
    null,
  );
  expect(sdk.clientIssueKind).toBe(ClientIssueKind.UncaughtError);
  expect(sdk.errorName).toBe('LazyPortLoadError');
});
