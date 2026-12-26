import { bg, en } from '@creativo/infrastructure/i18n/testing';
/*
 * THE COPY RULES for every new refusal (owner rulings 2026-10-26, OR-55,
 * `docs/architecture/decisions/2026-10-26-owner-rulings.md`), checked in
 * review. Every new `errors.<CODE>`:
 * - speaks in «ти», in sentence case;
 * - is at most two short sentences: first what happened, then the action;
 * - avoids «моля», «грешка» and «невалиден» when a plain word exists;
 * - offers «Опитай пак.» only when a retry can succeed;
 * - never promises that someone is looking into it;
 * - uses the staff vocabulary on staff surfaces;
 * - drops "please" in en;
 * - lands in bg and en in the same commit;
 * - words a reason one level down, as `<CODE>.<reason>`.
 * A code no web surface can reach gets no words: the surface's own generic
 * line answers it (the four `*_INVALID_INPUT` codes, OR-50).
 */

import { TestBed } from '@angular/core/testing';
import {
  Translation,
  TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, firstValueFrom, of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { StaffCapability } from '@creativo/domains/team/primitives';
import {
  AccessErrorCode,
  AppCheckErrorCode,
  IdentityErrorCode,
} from '@creativo/domains/identity/errors';
import {
  BookingErrorCode,
  CancellationRefusalCode,
  MoveErrorCode,
  StaffEditErrorCode,
} from '@creativo/domains/booking/errors';
import {
  GovernanceErrorCode,
  PrivacyErrorCode,
} from '@creativo/domains/governance/errors';
import {
  HttpsStatus,
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { StreakPublishErrorCode } from '@creativo/domains/loyalty/errors';
import { TimeErrorCode } from '@creativo/domains/foundation/errors';
import { bookingStatusWords } from '../booking/booking-status.words';
import { translateCodedError } from '@creativo/infrastructure/i18n/angular';
import { wordPipelineError, wordServerRefusal } from './word-pipeline-error';

/*
 * The cases of the legacy `wordError` (`booking-gateway.port.spec.ts`,
 * deleted in Phase 4b; ledger `docs/architecture/flips/phase-4b-delete.md`
 * §11.1), on the flipped vocabulary — plus the two consuming surfaces' copy
 * and the staff day's transition sentence, byte for byte in bg and en.
 */

/** A catalogue as a lookup: copy for the codes it knows, the code itself else. */
function catalogue(copy: Readonly<Record<string, string>>) {
  const known = new Map(Object.entries(copy));
  const asked: string[] = [];
  return {
    asked,
    translate: (code: string): string => {
      asked.push(code);
      return known.get(code) ?? code;
    },
  };
}

/** The real catalogue's `errors.<code>`, interpolated — `translateCodedError`'s contract. */
function errorsOf(errors: Readonly<Record<string, unknown>>) {
  return (code: string, params: Readonly<Record<string, unknown>>): string => {
    const template = Object.getOwnPropertyDescriptor(errors, code)?.value;
    if (typeof template !== 'string') return code;
    return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
      String(Object.getOwnPropertyDescriptor(params, name)?.value ?? ''),
    );
  };
}

const wired = (
  serverErrorCode: string,
  reason: { readonly refusal?: string; readonly field?: string } = {},
  serverParams: Readonly<Record<string, string | number>> = {},
): PipelineError => ({
  ...PipelineError.of(
    PipelineErrorCode.InvalidRequest,
    serverErrorCode,
    reason.refusal ?? null,
    reason.field ?? null,
  ),
  serverParams,
});

describe('wordPipelineError — the most specific words the catalogue has', () => {
  it('tries the server’s code one level deep, then the code, then the surface’s own', () => {
    const words = catalogue({ [BookingErrorCode.CallFailed]: 'generic' });
    const error = wired(BookingErrorCode.InvalidInput, {
      field: 'person_overlap',
    });
    expect(
      wordPipelineError(error, words.translate, BookingErrorCode.CallFailed),
    ).toBe('generic');
    expect(words.asked).toEqual([
      'BOOKING_INVALID_INPUT.person_overlap',
      'BOOKING_INVALID_INPUT',
      BookingErrorCode.CallFailed,
    ]);
  });

  it('stops at the first code with copy', () => {
    const words = catalogue({
      BOOKING_RESCHEDULE_CARRIED_SEAT_UNPLACEABLE: 'carried',
      'BOOKING_RESCHEDULE_CARRIED_SEAT_UNPLACEABLE.shop_only': 'shop only',
    });
    const refused = (refusal: string) =>
      wired(MoveErrorCode.CarriedSeatUnplaceable, { refusal });
    expect(wordPipelineError(refused('shop_only'), words.translate, 'x')).toBe(
      'shop only',
    );
    // A reason the catalogue does not know yet is the code's own copy.
    expect(wordPipelineError(refused('newer'), words.translate, 'x')).toBe(
      'carried',
    );
  });

  it('words a server code that names no reason by itself — the retryable cancel', () => {
    const words = catalogue({
      BOOKING_CANCEL_POLICY_UNAVAILABLE: 'try again in a moment',
      [BookingErrorCode.CallFailed]: 'generic',
    });
    const error = {
      ...PipelineError.of(
        PipelineErrorCode.Unavailable,
        CancellationRefusalCode.PolicyUnavailable,
        null,
        null,
      ),
    };
    expect(
      wordPipelineError(error, words.translate, BookingErrorCode.CallFailed),
    ).toBe('try again in a moment');
  });

  it('is the surface’s own code when the server sent none', () => {
    const words = catalogue({ [BookingErrorCode.CallFailed]: 'generic' });
    expect(
      wordPipelineError(
        PipelineError.bare(PipelineErrorCode.Unavailable),
        words.translate,
        BookingErrorCode.CallFailed,
      ),
    ).toBe('generic');
    expect(words.asked).toEqual([BookingErrorCode.CallFailed]);
  });
});

describe('wordPipelineError — today’s copy, in the real catalogues', () => {
  it('words the closed cancellation window with its hours and the surface’s reach (appointments page)', () => {
    const error = wired(
      CancellationRefusalCode.WindowClosed,
      {},
      {
        windowHours: 24,
      },
    );
    expect(
      wordPipelineError(
        error,
        errorsOf(en.errors),
        BookingErrorCode.CallFailed,
        {
          reach: en.booking.reach.call,
        },
      ),
    ).toBe(
      'Free cancellation ends 24 h before the appointment — call the shop.',
    );
    expect(
      wordPipelineError(
        error,
        errorsOf(bg.errors),
        BookingErrorCode.CallFailed,
        {
          reach: bg.booking.reach.call,
        },
      ),
    ).toBe(
      `Безплатното отказване е до 24 ч. преди часа — ${bg.booking.reach.call}.`,
    );
  });

  it('words a lost slot on the review step', () => {
    expect(
      wordPipelineError(
        wired(BookingErrorCode.SlotUnavailable),
        errorsOf(en.errors),
        BookingErrorCode.CallFailed,
      ),
    ).toBe('That time is already taken.');
  });

  it('words the staff day’s refused transition with today’s lowercase words — exact bg and en', () => {
    const error = wired(
      BookingErrorCode.TransitionNotAllowed,
      {},
      {
        fromBookingStatus: BookingStatus.Completed,
        toBookingStatus: BookingStatus.Confirmed,
      },
    );
    const words = {
      from: bookingStatusWords[BookingStatus.Completed],
      to: bookingStatusWords[BookingStatus.Confirmed],
    };
    expect(
      wordPipelineError(
        error,
        errorsOf(en.errors),
        IdentityErrorCode.CallFailed,
        words,
      ),
    ).toBe('The appointment cannot move from "completed" to "confirmed".');
    expect(
      wordPipelineError(
        error,
        errorsOf(bg.errors),
        IdentityErrorCode.CallFailed,
        words,
      ),
    ).toBe('Часът не може да мине от „completed“ към „confirmed“.');
  });

  it('words a reward the visit can no longer take — the staff edit’s `grant` reason (OR-13)', () => {
    const refused = (field: string) =>
      PipelineError.fromWire(`functions/${HttpsStatus.InvalidArgument}`, {
        errorCode: StaffEditErrorCode.InvalidCommand,
        field,
      });
    expect(
      wordPipelineError(
        refused('grant'),
        errorsOf(en.errors),
        BookingErrorCode.CallFailed,
      ),
    ).toBe("This reward no longer applies — it's been used or has expired.");
    expect(
      wordPipelineError(
        refused('grant'),
        errorsOf(bg.errors),
        BookingErrorCode.CallFailed,
      ),
    ).toBe('Тази награда вече не важи — използвана е или е изтекла.');
    // Any other field the command names is the code's own line.
    expect(
      wordPipelineError(
        refused('seatIds'),
        errorsOf(en.errors),
        BookingErrorCode.CallFailed,
      ),
    ).toBe(en.errors.BOOKING_STAFF_EDIT_INVALID_COMMAND);
  });
});

/*
 * A request the callable could not read (`*_INVALID_INPUT`, the edge's
 * `invalid-argument`) is a defect no user can act on, so its four keys were
 * deleted (OR-50): the surface's own generic line answers it, one level
 * down included. Read from the catalogue, never re-typed — the voice pass
 * owns that line's words. The admin privacy callables' own
 * (`PRIVACY_INVALID_INPUT`, audit-hardening Phase 3) never had words.
 */
const INVALID_INPUT_CODES: readonly string[] = [
  CancellationRefusalCode.InvalidInput,
  BookingErrorCode.ArrivedInvalidInput,
  BookingErrorCode.TipInvalidInput,
  BookingErrorCode.TransitionInvalidInput,
  PrivacyErrorCode.InvalidInput,
];

describe('wordPipelineError — an unreadable request is the surface’s generic line (OR-50)', () => {
  it.each(INVALID_INPUT_CODES)(
    'words %s, with or without its field, as BOOKING_CALL_FAILED',
    (errorCode) => {
      for (const words of [en, bg]) {
        expect(
          Object.getOwnPropertyDescriptor(words.errors, errorCode),
        ).toBeUndefined();
        for (const details of [{ errorCode }, { errorCode, field: 'seatId' }]) {
          const refused = PipelineError.fromWire(
            `functions/${HttpsStatus.InvalidArgument}`,
            details,
          );
          expect(refused.serverErrorCode).toBe(errorCode);
          expect(
            wordPipelineError(
              refused,
              errorsOf(words.errors),
              BookingErrorCode.CallFailed,
            ),
          ).toBe(words.errors.BOOKING_CALL_FAILED);
        }
      }
    },
  );
});

/**
 * One refusal a web surface can receive that had no `errors.<code>` words
 * before pass E (E-18, DEP-8): the status the edge answers it with
 * (`apps/functions/src/edge.ts`), the surface's own fallback, and its words
 * in both catalogues. Before, the staff day and the appointments page printed
 * their generic copy for these, and the onboarding flow the raw code. The
 * owner rulings of 2026-10-26 (OR-50, DEP-F35) re-worded the clumsy lines
 * before they shipped and dropped the four `*_INVALID_INPUT` rows (above).
 */
type WordedRefusal = {
  readonly errorCode: string;
  readonly status: HttpsStatus;
  readonly fallbackCode: string;
  readonly en: string;
  readonly bg: string;
};

const SIGN_IN_AGAIN = {
  en: 'Sign in again to continue.',
  bg: 'Влез отново, за да продължиш.',
} as const;
/**
 * The one not-allowed line (OR-50): the people refused are mostly staff
 * with stale claims, so it says what to do rather than who may.
 */
const FORBIDDEN = {
  en: "You don't have access to this. Sign in again or ask an admin.",
  bg: 'Нямаш права за това. Влез отново или питай администратора.',
} as const;
const GONE = {
  en: 'That appointment no longer exists.',
  bg: 'Този час вече не съществува.',
} as const;

type Words = { readonly en: string; readonly bg: string };

/** A refusal worded against `fallbackCode` — the copy its surface printed before. */
const refusalOn =
  (fallbackCode: string) =>
  (errorCode: string, status: HttpsStatus, words: Words): WordedRefusal => ({
    errorCode,
    status,
    fallbackCode,
    ...words,
  });

/**
 * The appointments page's cancel (`client-appointments.ts`,
 * `translateCancelError`) and the staff day's callables (`staff-dashboard.ts`,
 * `describeError`): their generic copy is `BOOKING_CALL_FAILED`.
 */
const booking = refusalOn(BookingErrorCode.CallFailed);
/**
 * The onboarding flow's registration (`wordFlowFailure`, which printed the
 * raw code for these): the identity flows' generic copy stands in as the
 * fallback here.
 */
const identity = refusalOn(IdentityErrorCode.CallFailed);
/**
 * The staff client card's export and erasure (audit-hardening Phase 3,
 * WS-C / WS-D — its presenter words a refusal against the generic
 * `PIPELINE_UNKNOWN`).
 * `PRIVACY_UNAUTHENTICATED` and `PRIVACY_INVALID_INPUT` reach no surface
 * (the card's block needs a signed-in admin and sends a well-formed call),
 * so they have no words.
 */
const privacy = refusalOn(PipelineErrorCode.Unknown);
/**
 * The staff client card's «Роли» block (security hardening S-WS-E — its
 * presenter words a refusal against the generic `PIPELINE_UNKNOWN`, the
 * privacy block's idiom). `GOVERNANCE_ROLES_UNAUTHENTICATED`, `…_SELF`,
 * `…_TARGET_SYSADMIN` and `…_INVALID` reach no surface (the block needs a
 * signed-in admin, hides itself on the viewer's own account and on a
 * sysadmin's, and sends only assignable roles), so they have no words.
 */
const roles = refusalOn(PipelineErrorCode.Unknown);
/**
 * App Check under ENFORCE (security hardening S-RU-24), on the staff client
 * card's privacy and «Роли» blocks — the five limited-use callables, worded
 * against the generic `PIPELINE_UNKNOWN`. `APP_CHECK_REQUIRED`: no verified
 * token. `APP_CHECK_REPLAYED` (review round 2): S-RU-31's standard fallback
 * re-sent a cached standard token an earlier fallback already consumed. A
 * reload builds a fresh App Check provider, so both say so.
 */
const appCheck = refusalOn(PipelineErrorCode.Unknown);
const RELOAD = {
  en: "We couldn't verify this device. Reload the page.",
  bg: 'Не успяхме да потвърдим това устройство. Презареди страницата.',
} as const;

const S = HttpsStatus;

const E18_WORDS: readonly WordedRefusal[] = [
  // The appointments page's cancel.
  booking(CancellationRefusalCode.NotCancellable, S.FailedPrecondition, {
    en: 'This appointment can no longer be cancelled.',
    bg: 'Този час вече не може да се откаже.',
  }),
  booking(
    CancellationRefusalCode.Unauthenticated,
    S.Unauthenticated,
    SIGN_IN_AGAIN,
  ),
  booking(CancellationRefusalCode.NotFound, S.NotFound, GONE),
  // The staff day: the walk-in commit, the lifecycle moves, the arrival, the
  // tip and the visit editor's save.
  booking(BookingErrorCode.CommitForbidden, S.PermissionDenied, FORBIDDEN),
  booking(BookingErrorCode.TransitionForbidden, S.PermissionDenied, FORBIDDEN),
  booking(BookingErrorCode.TransitionReopenWindowClosed, S.FailedPrecondition, {
    en: 'A settled appointment can only be reopened on its own day.',
    bg: 'Приключен час може да се върне в работа само в същия ден.',
  }),
  booking(BookingErrorCode.TransitionSlotTaken, S.FailedPrecondition, {
    en: "That time was taken in the meantime — the appointment can't be reinstated.",
    bg: 'Това време междувременно е заето — часът не може да се възстанови.',
  }),
  booking(
    BookingErrorCode.ArrivedUnauthenticated,
    S.Unauthenticated,
    SIGN_IN_AGAIN,
  ),
  booking(BookingErrorCode.ArrivedForbidden, S.PermissionDenied, FORBIDDEN),
  booking(BookingErrorCode.ArrivedNotFound, S.NotFound, GONE),
  booking(BookingErrorCode.ArrivedNotAllowed, S.FailedPrecondition, {
    en: "This appointment is settled — its arrival can't be changed.",
    bg: 'Часът е приключен — пристигането не може да се променя.',
  }),
  booking(
    BookingErrorCode.TipUnauthenticated,
    S.Unauthenticated,
    SIGN_IN_AGAIN,
  ),
  booking(BookingErrorCode.TipForbidden, S.PermissionDenied, FORBIDDEN),
  booking(BookingErrorCode.TipNotFound, S.NotFound, {
    en: 'That appointment no longer exists, or the person is no longer on it.',
    bg: 'Този час вече не съществува или човекът не е в него.',
  }),
  booking(StaffEditErrorCode.Unauthenticated, S.Unauthenticated, SIGN_IN_AGAIN),
  booking(StaffEditErrorCode.Forbidden, S.PermissionDenied, FORBIDDEN),
  // A booking or an edit that would seat a record under erasure
  // (audit-hardening Phase 3, WS-D): no retry can succeed, so the words
  // say what the desk can do instead.
  booking(BookingErrorCode.ClientErased, S.FailedPrecondition, {
    en: "This client's data was erased. Book them without a phone or e-mail.",
    bg: 'Данните на този клиент са изтрити. Запиши го без телефон и имейл.',
  }),
  // The onboarding flow's registration.
  identity(IdentityErrorCode.RegistrationUserNotFound, S.FailedPrecondition, {
    en: "We couldn't find your profile. Sign in again.",
    bg: 'Не намерихме профила ти. Влез отново.',
  }),
  // The code request on a deployed project with no login-OTP sender yet
  // (WS-0): a retry cannot succeed, so the words offer none.
  identity(IdentityErrorCode.OtpSendUnavailable, S.FailedPrecondition, {
    en: "Sign-in codes aren't being sent yet. Contact the shop.",
    bg: 'Кодовете за вход още не се изпращат. Свържи се със салона.',
  }),
  // `internal` on the wire, but its details reach the flow, which printed
  // the raw code (`wordFlowFailure`): worded like the identity flows' other
  // "our side" failures (`IDENTITY_TOKEN_MINTING_FAILURE`).
  identity(IdentityErrorCode.ClaimsPromotionFailure, S.Internal, {
    en: "We couldn't finish signing you up. Try again.",
    bg: 'Не успяхме да завършим регистрацията. Опитай пак.',
  }),
  // The staff client card's export (audit-hardening Phase 3, WS-C).
  privacy(PrivacyErrorCode.Forbidden, S.PermissionDenied, FORBIDDEN),
  privacy(PrivacyErrorCode.Unavailable, S.FailedPrecondition, {
    en: "This isn't on for the shop yet.",
    bg: 'Това още не е включено за салона.',
  }),
  privacy(PrivacyErrorCode.ClientNotFound, S.NotFound, {
    en: "We couldn't find this client.",
    bg: 'Не намерихме този клиент.',
  }),
  privacy(PrivacyErrorCode.ExportTooLarge, S.FailedPrecondition, {
    en: "There's too much data for one file. Contact support.",
    bg: 'Данните са твърде много за един файл. Свържи се с поддръжката.',
  }),
  // The staff client card's erasure (audit-hardening Phase 3, WS-D); the
  // link check answers the export too (P3-RU-37 (h)).
  privacy(PrivacyErrorCode.ErasureStaffAccount, S.FailedPrecondition, {
    en: "A staff account can't be erased here.",
    bg: 'Профил на служител не може да се изтрие оттук.',
  }),
  privacy(PrivacyErrorCode.AccountLinkMismatch, S.FailedPrecondition, {
    en: "The account doesn't match the client's record. Contact support.",
    bg: 'Профилът не съвпада със записа на клиента. Свържи се с поддръжката.',
  }),
  privacy(PrivacyErrorCode.ErasureTooLarge, S.FailedPrecondition, {
    en: 'There are too many records for one erasure. Contact support.',
    bg: 'Записите са твърде много за едно изтриване. Свържи се с поддръжката.',
  }),
  // The staff client card's roles change (security hardening S-WS-E).
  roles(GovernanceErrorCode.RolesForbidden, S.PermissionDenied, FORBIDDEN),
  roles(GovernanceErrorCode.RolesTargetNotFound, S.NotFound, {
    en: "We couldn't find this account.",
    bg: 'Не намерихме този профил.',
  }),
  roles(GovernanceErrorCode.RolesTargetNotRegistered, S.FailedPrecondition, {
    en: "This person hasn't finished signing up yet.",
    bg: 'Този човек още не е завършил регистрацията си.',
  }),
  roles(GovernanceErrorCode.RolesTargetErased, S.FailedPrecondition, {
    en: "This client's personal data was erased.",
    bg: 'Личните данни на този клиент са изтрити.',
  }),
  // A retry can succeed (the same act re-revokes), so the words offer one.
  roles(GovernanceErrorCode.RolesSessionsNotRevoked, S.Unavailable, {
    en: "The roles are saved, but the old sessions weren't ended. Try again.",
    bg: 'Ролите са запазени, но старите сесии не бяха прекратени. Опитай пак.',
  }),
  // App Check under ENFORCE: both refusals, one reload line.
  appCheck(AppCheckErrorCode.Required, S.FailedPrecondition, RELOAD),
  appCheck(AppCheckErrorCode.Replayed, S.FailedPrecondition, RELOAD),
];

describe('wordPipelineError — every UI-reachable refusal words as itself (E-18)', () => {
  it.each(E18_WORDS)(
    'words $errorCode in its own en and bg words, not the surface’s fallback',
    ({ errorCode, status, fallbackCode, en: enWords, bg: bgWords }) => {
      const refused = PipelineError.fromWire(`functions/${status}`, {
        errorCode,
      });
      expect(refused.serverErrorCode).toBe(errorCode);
      expect(
        wordPipelineError(refused, errorsOf(en.errors), fallbackCode),
      ).toBe(enWords);
      expect(
        wordPipelineError(refused, errorsOf(bg.errors), fallbackCode),
      ).toBe(bgWords);
    },
  );

  // One refusal, one line (OR-50): every not-allowed code — the staff day's
  // callables, the visit editor's save and the rhythm page's publish — says
  // the same words.
  it.each([
    BookingErrorCode.CommitForbidden,
    BookingErrorCode.ArrivedForbidden,
    BookingErrorCode.TipForbidden,
    BookingErrorCode.TransitionForbidden,
    StaffEditErrorCode.Forbidden,
    StreakPublishErrorCode.CallerNotAdmin,
    PrivacyErrorCode.Forbidden,
    GovernanceErrorCode.RolesForbidden,
  ])('words %s in the one not-allowed line', (errorCode) => {
    expect(errorsOf(en.errors)(errorCode, {})).toBe(FORBIDDEN.en);
    expect(errorsOf(bg.errors)(errorCode, {})).toBe(FORBIDDEN.bg);
  });
});

const CATALOGUES = new Map<string, Translation>([
  ['en', en],
  ['bg', bg],
]);

class CatalogueLoader implements TranslocoLoader {
  getTranslation(lang: string): Observable<Translation> {
    return of(CATALOGUES.get(lang) as Translation);
  }
}

describe('wordPipelineError — the DST gap end to end, wire to words', () => {
  let transloco: TranslocoService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTransloco({
          config: { availableLangs: ['en', 'bg'], defaultLang: 'en' },
          loader: CatalogueLoader,
        }),
      ],
    });
    transloco = TestBed.inject(TranslocoService);
  });

  // The callable refuses a wall clock the spring-forward erased; its
  // allowlisted details (`localDate`, `minute`, `timeZone`) ride the wire
  // into `PipelineError.serverParams` (`pipeline.error.spec.ts`), and the
  // surface's translate step — `translateCodedError`, as the review step and
  // the staff day call it — adds the `wallClock` the copy names.
  it.each([
    [
      'en',
      "2027-03-28T03:30 doesn't exist in Europe/Sofia — the clocks jump past it. Pick another time.",
    ],
    [
      'bg',
      '2027-03-28T03:30 не съществува в Europe/Sofia — часовникът го прескача. Избери друг час.',
    ],
  ])(
    'words the refused 03:30 with its wall clock and zone in %s',
    async (lang, sentence) => {
      await firstValueFrom(transloco.load(lang));
      transloco.setActiveLang(lang);
      const refused = PipelineError.fromWire('functions/invalid-argument', {
        errorCode: TimeErrorCode.DstGap,
        localDate: '2027-03-28',
        minute: 210,
        timeZone: 'Europe/Sofia',
      });

      expect(
        wordPipelineError(
          refused,
          (code, params) =>
            translateCodedError(transloco, { ...params, errorCode: code }),
          BookingErrorCode.CallFailed,
        ),
      ).toBe(sentence);
    },
  );
});

describe('wordPipelineError — a staff-access refusal end to end, wire to words (staff permissions P6)', () => {
  let transloco: TranslocoService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTransloco({
          config: { availableLangs: ['en', 'bg'], defaultLang: 'en' },
          loader: CatalogueLoader,
        }),
      ],
    });
    transloco = TestBed.inject(TranslocoService);
  });

  // The edge answers `permission-denied` with the capability the caller
  // lacks; it rides `serverParams`, and the surface's translate step reads
  // the sentence one level deeper by it — through the REAL catalogue.
  it.each([
    ['en', 'ACCESS_OWN_ONLY', 'HOURS', 'You can only change your own hours.'],
    [
      'bg',
      'ACCESS_OWN_ONLY',
      'HOURS',
      'Можеш да променяш само своето работно време.',
    ],
    ['bg', 'ACCESS_DENIED', 'ANALYTICS', 'Нямаш достъп до анализите.'],
    ['bg', 'ACCESS_DENIED', 'TEAM_MANAGE', 'Нямаш право да управляваш екипа.'],
    // A capability with no line of its own yet: the code's own sentence.
    [
      'bg',
      'ACCESS_DENIED',
      'BOOKING_MANAGE',
      'Нямаш право за това. Питай собственика.',
    ],
  ])('words %s %s %s', async (lang, errorCode, staffCapability, sentence) => {
    await firstValueFrom(transloco.load(lang));
    transloco.setActiveLang(lang);
    const refused = PipelineError.fromWire('functions/permission-denied', {
      errorCode,
      staffCapability,
    });
    expect(refused.serverParams).toEqual({ staffCapability });
    expect(
      wordPipelineError(
        refused,
        (code, params) =>
          translateCodedError(transloco, { ...params, errorCode: code }),
        BookingErrorCode.CallFailed,
      ),
    ).toBe(sentence);
  });
});

describe('wordServerRefusal — the server’s own words, or nothing', () => {
  const refused = (serverErrorCode: string | null, field: string | null) =>
    PipelineError.of(
      PipelineErrorCode.InvalidRequest,
      serverErrorCode,
      null,
      field,
    );

  it('answers the catalogue’s copy for the server’s code, one level deeper first', () => {
    const { translate, asked } = catalogue({
      'X_REFUSED.day': 'that day',
      X_REFUSED: 'refused',
    });
    expect(wordServerRefusal(refused('X_REFUSED', 'day'), translate)).toBe(
      'that day',
    );
    expect(wordServerRefusal(refused('X_REFUSED', null), translate)).toBe(
      'refused',
    );
    expect(asked).toEqual(['X_REFUSED.day', 'X_REFUSED']);
  });

  it('reads a staff-access refusal one level deeper by the capability it names (staff permissions P6)', () => {
    const access = (errorCode: string, staffCapability?: string) =>
      PipelineError.fromWire('functions/permission-denied', {
        errorCode,
        ...(staffCapability === undefined ? {} : { staffCapability }),
      });
    const { translate, asked } = catalogue({
      'ACCESS_DENIED.HOURS': 'no hours',
      ACCESS_DENIED: 'no right',
    });
    expect(wordServerRefusal(access('ACCESS_DENIED', 'HOURS'), translate)).toBe(
      'no hours',
    );
    // A capability with no line of its own falls back to the code's.
    expect(
      wordServerRefusal(access('ACCESS_DENIED', 'TIME_OFF'), translate),
    ).toBe('no right');
    expect(asked).toEqual([
      'ACCESS_DENIED.HOURS',
      'ACCESS_DENIED.TIME_OFF',
      'ACCESS_DENIED',
    ]);
    // A refusal that names none asks for the code alone.
    expect(wordServerRefusal(access('ACCESS_NOT_STAFF'), translate)).toBeNull();
  });

  it('words every access refusal of every capability in both catalogues — no code leaks to a screen', () => {
    for (const [lang, copy] of [
      ['bg', bg],
      ['en', en],
    ] as const) {
      const errors: Readonly<Record<string, string>> = copy.errors;
      const { translate } = catalogue(errors);
      for (const staffCapability of Object.values(StaffCapability)) {
        for (const errorCode of [
          AccessErrorCode.Denied,
          AccessErrorCode.OwnOnly,
        ]) {
          const worded = wordServerRefusal(
            PipelineError.fromWire('functions/permission-denied', {
              errorCode,
              staffCapability,
            }),
            translate,
          );
          expect(
            worded,
            `${lang} ${errorCode} ${staffCapability}`,
          ).not.toBeNull();
          expect(worded).not.toContain('ACCESS_');
        }
      }
      expect(errors[AccessErrorCode.NotStaff], lang).toBeTruthy();
      // The retired codes have no line left to rot.
      for (const retired of [
        'SCHEDULING_ROSTER_FORBIDDEN',
        'TEAM_FORBIDDEN',
        'ANALYTICS_FORBIDDEN',
      ]) {
        expect(Object.hasOwn(errors, retired), `${lang} ${retired}`).toBe(
          false,
        );
      }
      // …and the row labels the «Права» screen will draw from the dictionary.
      expect(Object.keys(copy.staff.permissions.capabilities)).toEqual(
        Object.values(StaffCapability),
      );
    }
  });

  it('answers null when the call named no server code, or the catalogue has no copy for it', () => {
    const { translate, asked } = catalogue({});
    expect(wordServerRefusal(refused(null, null), translate)).toBeNull();
    expect(asked).toEqual([]);
    expect(
      wordServerRefusal(refused('X_UNWORDED', null), translate),
    ).toBeNull();
  });
});
