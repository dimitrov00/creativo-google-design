import { describe, expect, it } from 'vitest';
import { utcMs } from '@creativo/domains/contracts/testing';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
  PhotoConsentStance,
} from './photo-consent.data';

/*
 * A client record's photo consent (`docs/designs/catalogue-editor.md`
 * «Gallery»): the two answers and their two recorders, the slice every new
 * record starts with, the guard the gallery reads, and the STRICT
 * read-time check — the answer is required on every stored body.
 */

const AT = utcMs('2026-12-17T09:00:00Z');

describe('PhotoConsent / PhotoConsentSource', () => {
  it('two answers and two recorders, SCREAMING, each once', () => {
    expect(CustomerPhotoConsent.ANSWERS).toEqual(['GRANTED', 'NOT_GIVEN']);
    expect(Object.values(PhotoConsentSource)).toEqual(['CLIENT', 'STAFF']);
  });
});

describe('CustomerPhotoConsent — the factories', () => {
  it('NONE: nobody asked — no, and no instant or recorder', () => {
    expect(CustomerPhotoConsent.NONE).toEqual({
      photoConsent: PhotoConsent.NotGiven,
      photoConsentAtUtcMs: null,
      photoConsentSource: null,
    });
  });

  it('recorded(): the answer, when, and by whom — a withdrawal keeps both', () => {
    expect(
      CustomerPhotoConsent.recorded(
        PhotoConsent.Granted,
        AT,
        PhotoConsentSource.Client,
      ),
    ).toEqual({
      photoConsent: 'GRANTED',
      photoConsentAtUtcMs: AT,
      photoConsentSource: 'CLIENT',
    });
    expect(
      CustomerPhotoConsent.recorded(
        PhotoConsent.NotGiven,
        AT,
        PhotoConsentSource.Staff,
      ),
    ).toEqual({
      photoConsent: 'NOT_GIVEN',
      photoConsentAtUtcMs: AT,
      photoConsentSource: 'STAFF',
    });
  });

  it('isGranted(): a yes only', () => {
    expect(
      CustomerPhotoConsent.isGranted(
        CustomerPhotoConsent.recorded(
          PhotoConsent.Granted,
          AT,
          PhotoConsentSource.Staff,
        ),
      ),
    ).toBe(true);
    expect(CustomerPhotoConsent.isGranted(CustomerPhotoConsent.NONE)).toBe(
      false,
    );
  });
});

describe('CustomerPhotoConsent.fieldFault — the strict read-time check', () => {
  it('passes NONE and every recorded answer', () => {
    expect(CustomerPhotoConsent.fieldFault(CustomerPhotoConsent.NONE)).toBe(
      null,
    );
    for (const answer of CustomerPhotoConsent.ANSWERS) {
      for (const source of Object.values(PhotoConsentSource)) {
        expect(
          CustomerPhotoConsent.fieldFault(
            CustomerPhotoConsent.recorded(answer, AT, source),
          ),
        ).toBe(null);
      }
    }
  });

  it('names the answer when it is absent or no member', () => {
    expect(CustomerPhotoConsent.fieldFault({})).toBe('photoConsent');
    for (const photoConsent of ['granted', 'YES', true, null, 1]) {
      expect(
        CustomerPhotoConsent.fieldFault({
          ...CustomerPhotoConsent.NONE,
          photoConsent,
        }),
        String(photoConsent),
      ).toBe('photoConsent');
    }
  });

  it('names the instant when it is neither an instant nor null', () => {
    for (const photoConsentAtUtcMs of [
      '2026-12-17',
      1.5,
      Number.NaN,
      undefined,
    ]) {
      expect(
        CustomerPhotoConsent.fieldFault({
          ...CustomerPhotoConsent.NONE,
          photoConsentAtUtcMs,
        }),
        String(photoConsentAtUtcMs),
      ).toBe('photoConsentAtUtcMs');
    }
  });

  it('names the recorder when it is neither a member nor null', () => {
    for (const photoConsentSource of ['client', 'ADMIN', 0, undefined]) {
      expect(
        CustomerPhotoConsent.fieldFault({
          ...CustomerPhotoConsent.NONE,
          photoConsentSource,
        }),
        String(photoConsentSource),
      ).toBe('photoConsentSource');
    }
  });
});

describe('CustomerPhotoConsent.stanceOf — where the answer stands', () => {
  it('three stances, SCREAMING, each once', () => {
    expect(Object.values(PhotoConsentStance)).toEqual([
      'GRANTED',
      'DECLINED',
      'NOT_ASKED',
    ]);
  });

  it('nobody asked: no, and no stamp', () => {
    expect(CustomerPhotoConsent.stanceOf(CustomerPhotoConsent.NONE)).toBe(
      PhotoConsentStance.NotAsked,
    );
  });

  it('a yes, whoever recorded it', () => {
    for (const source of [
      PhotoConsentSource.Client,
      PhotoConsentSource.Staff,
    ]) {
      expect(
        CustomerPhotoConsent.stanceOf(
          CustomerPhotoConsent.recorded(PhotoConsent.Granted, AT, source),
        ),
        source,
      ).toBe(PhotoConsentStance.Granted);
    }
  });

  it('a recorded no — an answer, or a yes taken back — is declined, not unasked', () => {
    expect(
      CustomerPhotoConsent.stanceOf(
        CustomerPhotoConsent.recorded(
          PhotoConsent.NotGiven,
          AT,
          PhotoConsentSource.Staff,
        ),
      ),
    ).toBe(PhotoConsentStance.Declined);
  });
});
