import { expect, it, vi } from 'vitest';
import { SchedulingError } from '@core/errors';
import { BarberId } from '@core/primitives';
import { blockFailureSentence } from './block-failure.words';

it('uses the host fallback without translating a local failure', () => {
  const translate = vi.fn(() => 'unexpected');
  const failure = SchedulingError.blockChairWithoutHome(BarberId.of('ivan'));
  expect(blockFailureSentence(failure, translate, 'No shop')).toBe('No shop');
  expect(translate).not.toHaveBeenCalled();
});
