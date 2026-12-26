import { signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  PhotoConsent,
  type PhotoConsentCall,
} from '@creativo/domains/customers/components';
import { Role } from '@creativo/domains/identity/components';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  CustomerId,
  Result,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { customerFixture } from '@creativo/domains/identity/testing';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  BARBER_VIEWER,
  georgiContext,
  wordsOf,
} from '../../testing/client-card.fixtures';
import {
  type ClientCardConsentDeps,
  createClientCardConsent,
} from './client-card-consent';

/*
 * The card's photo-consent slice: the group shows the record it was handed
 * for the card's own person, the act goes out once at a time under ONE
 * operation id (a retry of the refused act sends it again), and an answer
 * for a person no longer on the card is dropped.
 */

const RECORD = customerFixture();
const OTHER = customerFixture({ id: CustomerId.of('cus_other') });
const LATER = unwrapOk(UtcEpochMs.of(1_790_000_000_000));

type Answer = Result<PhotoConsentCall.Saved, PipelineError>;

function rig(over: Partial<ClientCardConsentDeps> = {}) {
  const calls: PhotoConsentCall.Set[] = [];
  const answers: ((answer: Answer) => void)[] = [];
  const setPhotoConsent = vi.fn(
    (call: PhotoConsentCall.Set) =>
      new Promise<Answer>((resolve) => {
        calls.push(call);
        answers.push(resolve);
      }),
  );
  let minted = 0;
  const customerId = signal<CustomerId | null>(RECORD.id);
  const context = signal(georgiContext());
  const online = signal(true);
  const slice = createClientCardConsent({
    consentPorts: { setPhotoConsent },
    ids: { nextId: () => `op-consent-${(minted += 1)}-000000` },
    words: signal(wordsOf('bg')),
    translateCode: signal((code: string) => code),
    customerId,
    online,
    context,
    now: () => LATER,
    ...over,
  });
  /** Answers the oldest call still out. */
  const answer = async (value: Answer) => {
    answers.shift()?.(value);
    await Promise.resolve();
    await Promise.resolve();
  };
  return { slice, calls, answer, customerId, context, online };
}

describe('createClientCardConsent', () => {
  it('shows nothing until the card’s record is handed in, and nothing for another person’s', () => {
    const { slice, customerId } = rig();
    expect(slice.photoConsent()).toBeNull();
    slice.setRecord(RECORD);
    expect(slice.photoConsent()?.stance).toBe('Не е питан');
    customerId.set(OTHER.id);
    expect(slice.photoConsent()).toBeNull();
  });

  it('is absent without the callable or the id source', () => {
    for (const over of [{ consentPorts: null }, { ids: null }]) {
      const { slice } = rig(over);
      slice.setRecord(RECORD);
      expect(slice.photoConsent()).toBeNull();
    }
  });

  it('sends the offered act once, keeps the recorded answer, and offers the withdrawal', async () => {
    const { slice, calls, answer } = rig();
    slice.setRecord(RECORD);
    const sent = slice.setPhotoConsent(PhotoConsent.Granted);
    expect(slice.photoConsent()?.busy).toBe(true);
    // One at a time; and never an act the group does not offer.
    void slice.setPhotoConsent(PhotoConsent.Granted);
    void slice.setPhotoConsent(PhotoConsent.NotGiven);
    expect(calls).toEqual([
      {
        customerId: RECORD.id,
        photoConsent: PhotoConsent.Granted,
        operationId: 'op-consent-1-000000',
      },
    ]);
    await answer(Result.ok({ photoConsent: PhotoConsent.Granted }));
    await sent;
    const vm = slice.photoConsent();
    expect(vm?.stance).toBe('Съгласен');
    expect(vm?.source).toBe('Каза го лично на екипа');
    expect(vm?.consentStatus).toBe('Съгласието е записано.');
    expect(vm?.action?.photoConsent).toBe(PhotoConsent.NotGiven);
    expect(vm?.busy).toBe(false);
  });

  it('a refused act is said, and its retry sends the SAME call', async () => {
    const { slice, calls, answer } = rig();
    slice.setRecord(RECORD);
    const first = slice.setPhotoConsent(PhotoConsent.Granted);
    await answer(Result.err(PipelineError.bare(PipelineErrorCode.Unknown)));
    await first;
    expect(slice.photoConsent()?.consentStatus).toBe(PipelineErrorCode.Unknown);
    expect(slice.photoConsent()?.stance).toBe('Не е питан');
    const retry = slice.setPhotoConsent(PhotoConsent.Granted);
    await answer(Result.ok({ photoConsent: PhotoConsent.Granted }));
    await retry;
    expect(calls).toHaveLength(2);
    expect(calls[1]).toBe(calls[0]);
  });

  it('an answer for a person no longer on the card is dropped', async () => {
    const { slice, answer, customerId } = rig();
    slice.setRecord(RECORD);
    const sent = slice.setPhotoConsent(PhotoConsent.Granted);
    slice.reset();
    customerId.set(OTHER.id);
    slice.setRecord(OTHER);
    await answer(Result.ok({ photoConsent: PhotoConsent.Granted }));
    await sent;
    expect(slice.photoConsent()?.stance).toBe('Не е питан');
    expect(slice.photoConsent()?.consentStatus).toBeNull();
  });

  it('no act offline, for a viewer outside the book, or on a record being erased', () => {
    const { slice, online, context } = rig();
    slice.setRecord(RECORD);
    online.set(false);
    expect(slice.photoConsent()?.action).toBeNull();
    online.set(true);
    context.set(
      georgiContext({
        viewer: { ...BARBER_VIEWER, roles: [Role.ContentManager] },
      }),
    );
    expect(slice.photoConsent()?.action).toBeNull();
    context.set(georgiContext());
    slice.setRecord({ ...RECORD, ...ErasureLifecycle.begin(LATER) });
    expect(slice.photoConsent()?.action).toBeNull();
  });
});
