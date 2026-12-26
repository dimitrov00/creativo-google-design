import { describe, expect, it } from 'vitest';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { Role } from '@creativo/domains/identity/components';
import {
  HttpsStatus,
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { PrivacyErrorCode } from '@creativo/domains/governance/errors';
import { customerFixture } from '@creativo/domains/identity/testing';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import type { TranslateCode } from '@creativo/infrastructure/i18n';
import { catalogueOf, wordsOf } from '../testing/client-card.fixtures';
import {
  type ClientConsentInput,
  clientPhotoConsentVm,
} from './client-consent.presenter';
import { ClientConsentPhase } from './client-pages.vm';

/*
 * «Снимки от посещенията» on the staff client card: where the client's
 * answer stands, who recorded it, the act staff may take told in person,
 * and how that act ended — from the REAL catalogue, in both languages.
 */

/** `errors.<code>` from the real catalogue, the code itself when it has none. */
function errorsOf(lang: 'bg' | 'en'): TranslateCode {
  const errors = new Map(
    Object.entries(catalogueOf(lang)['errors'] as Record<string, string>),
  );
  return (code) => errors.get(code) ?? code;
}

const AGREED_IN_PERSON = customerFixture(
  CustomerPhotoConsent.recorded(
    PhotoConsent.Granted,
    FIXTURE_NOW_UTC_MS,
    PhotoConsentSource.Staff,
  ),
);

function inputOf(
  lang: 'bg' | 'en',
  over: Partial<ClientConsentInput> = {},
): ClientConsentInput {
  return {
    words: wordsOf(lang).photoConsent,
    record: customerFixture(),
    viewerRoles: [Role.Barber],
    online: true,
    state: { clientConsentPhase: ClientConsentPhase.Idle },
    translateCode: errorsOf(lang),
    ...over,
  };
}

describe('clientPhotoConsentVm', () => {
  it('nobody asked: «Не е питан», no recorder, and the barber may record a yes', () => {
    expect(clientPhotoConsentVm(inputOf('bg'))).toEqual({
      title: 'Снимки от посещенията',
      stance: 'Не е питан',
      source: null,
      action: { label: 'Съгласи се лично', photoConsent: PhotoConsent.Granted },
      busy: false,
      consentStatus: null,
      note: 'Снимка от посещение се показва в галерията на услугата само със съгласието на клиента. Без него чака, видима само за екипа.',
    });
    expect(clientPhotoConsentVm(inputOf('en'))).toMatchObject({
      title: 'Photos from visits',
      stance: 'Not asked',
      action: { label: 'Agreed in person', photoConsent: PhotoConsent.Granted },
    });
  });

  it('agreed in person: says so and who recorded it, and offers the withdrawal', () => {
    const bg = clientPhotoConsentVm(
      inputOf('bg', { record: AGREED_IN_PERSON }),
    );
    expect(bg.stance).toBe('Съгласен');
    expect(bg.source).toBe('Каза го лично на екипа');
    expect(bg.action).toEqual({
      label: 'Оттегли съгласието',
      photoConsent: PhotoConsent.NotGiven,
    });
    const en = clientPhotoConsentVm(
      inputOf('en', { record: AGREED_IN_PERSON }),
    );
    expect([en.stance, en.source, en.action?.label]).toEqual([
      'Agreed',
      'Told the team in person',
      'Withdraw consent',
    ]);
  });

  it('a no the client set in their account: «Отказал», from their account', () => {
    const declined = customerFixture(
      CustomerPhotoConsent.recorded(
        PhotoConsent.NotGiven,
        FIXTURE_NOW_UTC_MS,
        PhotoConsentSource.Client,
      ),
    );
    const vm = clientPhotoConsentVm(inputOf('bg', { record: declined }));
    expect([vm.stance, vm.source]).toEqual([
      'Отказал',
      'Отбеляза го в профила си',
    ]);
    expect(
      clientPhotoConsentVm(inputOf('en', { record: declined })).stance,
    ).toBe('Declined');
  });

  it('no act for a viewer who does not work the book, on a record being erased, or offline', () => {
    expect(
      clientPhotoConsentVm(
        inputOf('bg', { viewerRoles: [Role.ContentManager] }),
      ).action,
    ).toBeNull();
    expect(
      clientPhotoConsentVm(
        inputOf('bg', {
          record: {
            ...customerFixture(),
            ...ErasureLifecycle.begin(FIXTURE_NOW_UTC_MS),
          },
        }),
      ).action,
    ).toBeNull();
    const offline = clientPhotoConsentVm(inputOf('bg', { online: false }));
    expect(offline.action).toBeNull();
    // The answer itself stays readable offline.
    expect(offline.stance).toBe('Не е питан');
  });

  it('the act on its way, recorded, or refused — in the server’s own words', () => {
    expect(
      clientPhotoConsentVm(
        inputOf('bg', {
          state: { clientConsentPhase: ClientConsentPhase.Running },
        }),
      ).busy,
    ).toBe(true);
    const done = (photoConsent: PhotoConsent, lang: 'bg' | 'en') =>
      clientPhotoConsentVm(
        inputOf(lang, {
          state: { clientConsentPhase: ClientConsentPhase.Done, photoConsent },
        }),
      ).consentStatus;
    expect(done(PhotoConsent.Granted, 'bg')).toBe('Съгласието е записано.');
    expect(done(PhotoConsent.NotGiven, 'bg')).toBe('Съгласието е оттеглено.');
    expect(done(PhotoConsent.Granted, 'en')).toBe('Consent recorded.');
    expect(done(PhotoConsent.NotGiven, 'en')).toBe('Consent withdrawn.');
    const erased = PipelineError.fromWire(
      `functions/${HttpsStatus.FailedPrecondition}`,
      { errorCode: PrivacyErrorCode.PhotoConsentErased },
    );
    expect(
      clientPhotoConsentVm(
        inputOf('bg', {
          state: {
            clientConsentPhase: ClientConsentPhase.Refused,
            consentError: erased,
          },
        }),
      ).consentStatus,
    ).toBe(
      'Данните на този клиент са изтрити, затова съгласието не може да се запише.',
    );
    expect(
      clientPhotoConsentVm(
        inputOf('bg', {
          state: {
            clientConsentPhase: ClientConsentPhase.Refused,
            consentError: PipelineError.bare(PipelineErrorCode.Unknown),
          },
        }),
      ).consentStatus,
    ).toBe(errorsOf('bg')(PipelineErrorCode.Unknown, {}));
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const input = deepFreeze(inputOf('bg', { record: AGREED_IN_PERSON }));
    expect(clientPhotoConsentVm(input)).toEqual(clientPhotoConsentVm(input));
  });
});
