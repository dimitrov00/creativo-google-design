import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EnvironmentProviders, Injectable, inject } from '@angular/core';
import {
  ComponentFixture,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import {
  Translation,
  TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { BehaviorSubject, Observable, of } from 'rxjs';
import {
  APPOINTMENT_READ_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  CONTACT_CHANGE_PORTS,
  CUSTOMER_PORTS,
  DEFAULT_LOCATION_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  INBOX_PORTS,
  LOCATION_LOAD_PORTS,
  PHOTO_CONSENT_PORTS,
  PROFILE_PORTS,
  READ_AS_SESSION_PORTS,
  STAGED_UPLOAD_PORTS,
  TEAM_ADMIN_PORTS,
} from '@creativo/infrastructure/ports';
import { teamAdminPorts } from '@creativo/infrastructure/callables';
import { BirthDate, Email } from '@creativo/domains/foundation/components';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
  type PhotoConsentCall,
} from '@creativo/domains/customers/components';
import {
  type IdentityCall,
  type Principal,
  Role,
} from '@creativo/domains/identity/components';
import type { Customer } from '@creativo/domains/customers/entities';
import type { User } from '@creativo/domains/identity/entities';
import type { ContactChangePorts } from '@creativo/domains/identity/ports';
import { Callables, type StoredFile } from '@creativo/domains/contracts/ports';
import {
  BarberId,
  CustomerId,
  OtpId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { AccountsErrorCode } from '@creativo/domains/identity/errors';
import {
  MediaError,
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import {
  customerFixture,
  memoryAuthSessionPorts,
  memoryCustomerPorts,
  memoryProfilePorts,
  principalFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { locationFixture } from '@creativo/domains/booking/testing';
import {
  memoryAppointmentReadPorts,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  memoryAvatarPorts,
  memoryClockPorts,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  memoryCatalogReadPorts,
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { memoryInboxPorts } from '@creativo/domains/notifications/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import { UiDateField, UiDateFieldFill } from '@creativo/ui/selection-and-input';
import { ClientProfile } from './client-profile';

const USER_ID = UserId.of('user_1');

/** Ада Тестова, registered — her `users/{uid}` body as stored. */
function user(overrides?: { birthDate?: string; email?: string }): User {
  return registeredUserFixture({
    id: USER_ID,
    firstName: 'Ада',
    lastName: 'Тестова',
    birthDate:
      overrides?.birthDate === undefined
        ? null
        : BirthDate.of(overrides.birthDate),
    email: overrides?.email === undefined ? null : Email.parse(overrides.email),
  });
}

/** The two age-window refusals' sentences, as the app's catalogue ships them. */
type AgeWindowCopy = {
  readonly IDENTITY_BIRTH_DATE_TOO_YOUNG: string;
  readonly IDENTITY_BIRTH_DATE_TOO_OLD: string;
};

/** Read the shipped words for tests of the age window and email change. */
function profileCatalogue(lang: 'bg' | 'en') {
  const file = resolve(
    __dirname,
    `../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
  );
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
  const catalogue = JSON.parse(readFileSync(file, 'utf8')) as {
    readonly errors: AgeWindowCopy;
    readonly account: { readonly profile: { readonly change: Translation } };
  };
  return catalogue;
}

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({} as Translation);
  }
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg', 'en'],
      defaultLang: 'en',
      fallbackLang: 'en',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

interface Harness {
  fixture: ComponentFixture<ClientProfile>;
  host: HTMLElement;
  /** Every edit the page sent through `updateProfile`, in order. */
  saved: IdentityCall.UpdateProfile[];
  uploads: Blob[];
  removals: string[];
  /** Every `setPhotoConsent` the photos section sent, in order. */
  consents: PhotoConsentCall.Set[];
  settle(): Promise<void>;
}

async function render(options?: {
  principals?: BehaviorSubject<Principal>;
  contact?: ContactChangePorts;
  readAs?: boolean;
  profile?: User | null;
  /** The `updateProfile` call fails as a store failure, writing nothing. */
  writeFails?: boolean;
  uploadResult?: () => Result<StoredFile, MediaError>;
  photoUrl?: string | null;
  removeResult?: () => Result<void, MediaError>;
  /** The active language when the page opens — the catalogue's default (`en`) unless given. */
  lang?: 'bg' | 'en';
  /** The account's client record — none (staff, never a client) unless given. */
  customer?: Customer;
}): Promise<Harness> {
  const consents: PhotoConsentCall.Set[] = [];
  const saved: IdentityCall.UpdateProfile[] = [];
  const uploads: Blob[] = [];
  const removals: string[] = [];
  const profile = options?.profile === undefined ? user() : options.profile;
  const users = new Map<UserId, User>();
  if (profile !== null) users.set(profile.id, profile);
  const avatars = memoryAvatarPorts();

  await TestBed.configureTestingModule({
    imports: [ClientProfile],
    providers: [
      provideRouter([]),
      ...(options?.contact
        ? [{ provide: CONTACT_CHANGE_PORTS, useValue: options.contact }]
        : []),
      {
        provide: READ_AS_SESSION_PORTS,
        useValue: {
          observeReadAs: () =>
            of(options?.readAs ? { readAsSessionId: 'session' } : null),
        },
      },
      ...provideTestI18n(),
      // The site header's menu links only the landing sections drawn.
      { provide: CATALOG_PORTS, useValue: memoryCatalogReadPorts() },
      {
        provide: AUTH_SESSION_PORTS,
        useValue: memoryAuthSessionPorts({
          principals$:
            options?.principals ??
            new BehaviorSubject<Principal>(principalFixture.client(USER_ID)),
          displayName: 'Ада Тестова',
        }),
      },
      { provide: PROFILE_PORTS, useValue: memoryProfilePorts(users) },
      {
        provide: GATEWAY_PORTS,
        useValue: scriptedGatewayPorts({
          [Callables.UpdateProfile]: (edits) => {
            if (options?.writeFails) {
              return Result.err(PipelineError.fromWire('internal', null));
            }
            saved.push(edits);
            return Result.ok({ changed: true });
          },
        }),
      },
      {
        provide: AVATAR_PORTS,
        useValue: {
          ...avatars,
          findAvatar: async () =>
            Result.ok(
              options?.photoUrl
                ? { url: options.photoUrl, path: 'avatars/user_1' }
                : null,
            ),
          uploadAvatar: async (userId: UserId, image: Blob) => {
            uploads.push(image);
            return (
              options?.uploadResult?.() ??
              Result.ok({ url: 'http://avatar/user_1', path: 'avatars/user_1' })
            );
          },
          removeAvatar: async (userId: UserId) => {
            removals.push(userId);
            return options?.removeResult?.() ?? Result.ok(undefined);
          },
        },
      },
      // A linked barber's pick goes to their record (`setBarberPhoto`):
      // the Team calls over the same gateway, a staging folder and ids.
      {
        provide: TEAM_ADMIN_PORTS,
        useFactory: () => teamAdminPorts(inject(GATEWAY_PORTS)),
      },
      {
        provide: STAGED_UPLOAD_PORTS,
        useValue: { stageUpload: async () => Result.ok(undefined) },
      },
      { provide: ID_PORTS, useValue: { nextId: () => 'minted-id-00000001' } },
      // The photos section reads the account's own client record and
      // records its answer.
      {
        provide: CUSTOMER_PORTS,
        useValue: memoryCustomerPorts(
          options?.customer === undefined ? [] : [options.customer],
        ),
      },
      {
        provide: PHOTO_CONSENT_PORTS,
        useValue: {
          setPhotoConsent: async (call: PhotoConsentCall.Set) => {
            consents.push(call);
            return Result.ok({ photoConsent: call.photoConsent });
          },
        },
      },
      // The birth-date window's age day, pinned.
      {
        provide: CLOCK_PORTS,
        useValue: memoryClockPorts(utcMs('2026-01-01T00:00:00.000Z')),
      },
      // The shared header renders the menu, whose bookings row counts
      // upcoming visits.
      {
        // The shell menu's notifications row reads the inbox.
        provide: INBOX_PORTS,
        useValue: memoryInboxPorts(new Map()),
      },
      {
        provide: APPOINTMENT_READ_PORTS,
        useValue: memoryAppointmentReadPorts([]),
      },
      // …and its schedule row names the default location's shop day.
      {
        provide: LOCATION_LOAD_PORTS,
        useValue: memoryLocationLoadPorts(
          memoryProgramsWorld({ locations: [locationFixture()] }),
        ),
      },
      {
        provide: DEFAULT_LOCATION_PORTS,
        useValue: memoryDefaultLocationPorts(),
      },
    ],
  }).compileComponents();

  if (options?.lang !== undefined) {
    TestBed.inject(TranslocoService).setActiveLang(options.lang);
  }
  if (options?.contact) {
    const lang = options.lang ?? 'en';
    const { change } = profileCatalogue(lang).account.profile;
    TestBed.inject(TranslocoService).setTranslation(
      { account: { profile: { change } } },
      lang,
    );
  }
  const fixture = TestBed.createComponent(ClientProfile);
  // A save travels click → store → use case → getProfile → saveProfile →
  // signal, which is several promise generations; each pass flushes one.
  const settle = async () => {
    for (let pass = 0; pass < 8; pass++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  };
  await settle();
  return {
    fixture,
    host: fixture.nativeElement,
    saved,
    uploads,
    removals,
    consents,
    settle,
  };
}

function click(host: HTMLElement, testId: string): void {
  host.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.click();
}

function type(host: HTMLElement, testId: string, value: string): void {
  const input = host.querySelector<HTMLInputElement>(
    `[data-testid="${testId}"]`,
  );
  if (!input) throw new Error(`no input ${testId}`);
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

describe('ClientProfile', () => {
  const challenge = {
    currentId: OtpId.of('old'),
    replacementId: OtpId.of('new'),
  };
  const emailOwner = user({ email: 'ada@example.com' });
  const contactFixture = () => ({
    requestContactChange: vi.fn(async () => Result.ok(challenge)),
    confirmContactChange: vi.fn(async () => Result.ok({ changed: true })),
  });
  const enterCode = (host: HTMLElement, testId: string, value: string) => {
    const slot = host.querySelector<HTMLInputElement>(
      `[data-testid="${testId}"] input`,
    );
    if (!slot) throw new Error('Missing code field');
    slot.value = value;
    slot.dispatchEvent(new Event('input'));
  };

  it('keeps the rehearsal hidden in support read-as sessions', async () => {
    const { host } = await render({
      profile: emailOwner,
      contact: contactFixture(),
      readAs: true,
    });
    expect(
      host.querySelector('button[data-testid="profile-row-email"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="profile-contact-locked"]'),
    ).not.toBeNull();
  });

  it.each(['bg', 'en'] as const)(
    'checks both codes before the owner explicitly confirms, then signs out (%s)',
    async (lang) => {
      const contact = contactFixture();
      const { host, fixture, settle, saved } = await render({
        profile: emailOwner,
        contact,
        lang,
      });
      const logout = vi
        .spyOn(TestBed.inject(AUTH_SESSION_PORTS), 'signOut')
        .mockResolvedValue(Result.ok(undefined));
      const navigate = vi
        .spyOn(TestBed.inject(Router), 'navigateByUrl')
        .mockResolvedValue(true);
      click(host, 'profile-row-email');
      fixture.detectChanges();
      const submit = host.querySelector<HTMLButtonElement>(
        '[data-testid="profile-sheet-save"]',
      );
      if (!submit) throw new Error('Missing email submit button');
      expect(submit.textContent).toContain(
        lang === 'bg' ? 'Изпрати двата кода' : 'Send both codes',
      );
      for (const invalid of ['missing-at', 'ADA@example.com']) {
        type(host, 'profile-email-input', invalid);
        fixture.detectChanges();
        expect(submit.disabled).toBe(true);
      }
      type(host, 'profile-email-input', 'NEW@example.com');
      fixture.detectChanges();
      submit.click();
      submit.click();
      await settle();
      expect(contact.requestContactChange).toHaveBeenCalledExactlyOnceWith(
        USER_ID,
        { replacementEmail: 'new@example.com' },
      );
      enterCode(host, 'profile-current-code', '012345');
      fixture.detectChanges();
      expect(submit.disabled).toBe(true);
      enterCode(host, 'profile-replacement-code', '654321');
      fixture.detectChanges();
      expect(submit.disabled).toBe(false);
      expect(contact.confirmContactChange).not.toHaveBeenCalled();
      submit.click();
      await settle();
      expect(contact.confirmContactChange).toHaveBeenCalledExactlyOnceWith(
        USER_ID,
        {
          ...challenge,
          currentCode: '012345',
          replacementCode: '654321',
        },
      );
      expect(saved).toHaveLength(0);
      expect(logout).toHaveBeenCalledOnce();
      expect(navigate).toHaveBeenCalledWith('/auth');
    },
  );

  it('offers a new pair after refusal without handing either code to the next request', async () => {
    const contact = contactFixture();
    contact.confirmContactChange.mockResolvedValue(
      Result.ok({ changed: false }),
    );
    const { host, fixture, settle } = await render({
      profile: emailOwner,
      contact,
    });
    const logout = vi.spyOn(TestBed.inject(AUTH_SESSION_PORTS), 'signOut');
    click(host, 'profile-row-email');
    fixture.detectChanges();
    type(host, 'profile-email-input', 'new@example.com');
    fixture.detectChanges();
    click(host, 'profile-sheet-save');
    await settle();
    enterCode(host, 'profile-current-code', '000000');
    enterCode(host, 'profile-replacement-code', '111111');
    fixture.detectChanges();
    click(host, 'profile-sheet-save');
    await settle();
    expect(
      host.querySelector('[data-testid="profile-email-error"]')?.textContent,
    ).toContain('Check both codes');
    expect(logout).not.toHaveBeenCalled();
    click(host, 'profile-email-back');
    await settle();
    click(host, 'profile-sheet-save');
    await settle();
    expect(contact.requestContactChange).toHaveBeenCalledTimes(2);
    expect(host.querySelectorAll('ui-otp-field input')).toHaveLength(12);
    for (const slot of host.querySelectorAll<HTMLInputElement>(
      'ui-otp-field input',
    ))
      expect(slot.value).toBe('');
  });

  it('retries local sign-out without replaying the two spent codes', async () => {
    const contact = contactFixture();
    const { host, fixture, settle } = await render({
      profile: emailOwner,
      contact,
    });
    const logout = vi
      .spyOn(TestBed.inject(AUTH_SESSION_PORTS), 'signOut')
      .mockResolvedValueOnce(
        Result.err(PipelineError.bare(PipelineErrorCode.Unavailable)),
      )
      .mockResolvedValueOnce(Result.ok(undefined));
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigateByUrl')
      .mockResolvedValue(true);
    click(host, 'profile-row-email');
    fixture.detectChanges();
    type(host, 'profile-email-input', 'new@example.com');
    fixture.detectChanges();
    click(host, 'profile-sheet-save');
    await settle();
    enterCode(host, 'profile-current-code', '012345');
    enterCode(host, 'profile-replacement-code', '654321');
    fixture.detectChanges();
    click(host, 'profile-sheet-save');
    await settle();
    expect(navigate).not.toHaveBeenCalled();
    expect(host.querySelector('ui-otp-field')).toBeNull();
    expect(
      host.querySelector('[data-testid="profile-email-error"]'),
    ).not.toBeNull();
    click(host, 'profile-sheet-save');
    await settle();
    expect(contact.confirmContactChange).toHaveBeenCalledOnce();
    expect(logout).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith('/auth');
  });

  it('discards a late successful answer after another account signs in', async () => {
    const principals = new BehaviorSubject<Principal>(
      principalFixture.client(USER_ID),
    );
    const contact = contactFixture();
    contact.confirmContactChange.mockImplementationOnce(async () => {
      principals.next(principalFixture.client(UserId.of('other')));
      return Result.ok({ changed: true });
    });
    const { host, fixture, settle } = await render({
      profile: emailOwner,
      contact,
      principals,
    });
    const logout = vi.spyOn(TestBed.inject(AUTH_SESSION_PORTS), 'signOut');
    click(host, 'profile-row-email');
    fixture.detectChanges();
    type(host, 'profile-email-input', 'new@example.com');
    fixture.detectChanges();
    click(host, 'profile-sheet-save');
    await settle();
    enterCode(host, 'profile-current-code', '012345');
    enterCode(host, 'profile-replacement-code', '654321');
    fixture.detectChanges();
    click(host, 'profile-sheet-save');
    await settle();
    expect(contact.confirmContactChange).toHaveBeenCalledOnce();
    expect(host.querySelector('ui-otp-field')).toBeNull();
    expect(logout).not.toHaveBeenCalled();
  });

  it('renders every value read-only, with no input chrome on the page itself', async () => {
    const { host } = await render({
      profile: user({ birthDate: '2000-05-05', email: 'ada@example.com' }),
    });

    expect(host.getAttribute('data-state')).toBe('ready');
    expect(
      host.querySelector('[data-testid="profile-row-name-value"]')?.textContent,
    ).toContain('Ада Тестова');
    expect(
      host.querySelector('[data-testid="profile-row-phone-value"]')
        ?.textContent,
    ).toContain('+359');
    expect(
      host.querySelector('[data-testid="profile-row-email-value"]')
        ?.textContent,
    ).toContain('ada@example.com');
    // The page is a list of facts until a row is tapped.
    expect(host.querySelector('main input[uiTextField]')).toBeNull();
  });

  it('prints the birth date as the civil day it is stored as, in English', async () => {
    const { host } = await render({
      profile: user({ birthDate: '2000-05-05' }),
    });

    const birthday = host.querySelector('[data-testid="profile-row-birthday"]');
    expect(birthday?.getAttribute('data-empty')).toBe('false');
    expect(
      host
        .querySelector('[data-testid="profile-row-birthday-value"]')
        ?.textContent?.trim(),
    ).toBe('May 5, 2000');
  });

  it('prints the birth date as the civil day it is stored as, in Bulgarian', async () => {
    const { host } = await render({
      profile: user({ birthDate: '2000-05-05' }),
      lang: 'bg',
    });

    expect(
      host
        .querySelector('[data-testid="profile-row-birthday-value"]')
        ?.textContent?.trim(),
    ).toBe('5 май 2000 г.');
  });

  it('marks an unset birthday and an unset email as empty, with invitation copy', async () => {
    const { host } = await render({ profile: user() });

    const birthday = host.querySelector('[data-testid="profile-row-birthday"]');
    expect(birthday?.getAttribute('data-empty')).toBe('true');
    const email = host.querySelector('[data-testid="profile-row-email"]');
    expect(email?.getAttribute('data-empty')).toBe('true');
  });

  it('keeps phone and email honestly inert — no interactive grammar, no chevron', async () => {
    const { host } = await render({
      profile: user({ email: 'ada@example.com' }),
    });

    for (const id of ['profile-row-phone', 'profile-row-email']) {
      const row = host.querySelector(`[data-testid="${id}"]`);
      // The ELEMENT row form: not a button, not an anchor.
      expect(row?.tagName.toLowerCase()).toBe('ui-list-row');
      // No `uiInteractive` → no state layer, no press, no focus ring.
      expect(row?.hasAttribute('data-interactive')).toBe(false);
      // No disclosure chevron: a row without one reads as a fact, not a door.
      expect(row?.querySelector('ui-icon')).toBeNull();
    }
    // One footnote says why, instead of a badge shouting over each value:
    // the section's footer, under its group (≙ a Section footer).
    const locked = host.querySelector('[data-testid="profile-contact-locked"]');
    expect(locked?.classList).toContain('ui-list-group__footer');
    expect(locked?.previousElementSibling?.getAttribute('data-testid')).toBe(
      'profile-rows-contact',
    );
  });

  it('opens ONE sheet, seeded from the snapshot, when the name row is tapped', async () => {
    const { host, fixture } = await render();

    click(host, 'profile-row-name');
    fixture.detectChanges();

    expect(host.querySelectorAll('ui-modal-sheet').length).toBe(1);
    expect(
      host.querySelector('[data-testid="profile-edit-name"]'),
    ).not.toBeNull();
    expect(
      host.querySelector<HTMLInputElement>('[data-testid="profile-first-name"]')
        ?.value,
    ).toBe('Ада');
    expect(
      host.querySelector('[data-testid="profile-edit-birthday"]'),
    ).toBeNull();
  });

  it('reuses that same sheet instance for the birthday editor', async () => {
    const { host, fixture } = await render();

    click(host, 'profile-row-birthday');
    fixture.detectChanges();

    expect(host.querySelectorAll('ui-modal-sheet').length).toBe(1);
    expect(
      host.querySelector('[data-testid="profile-edit-birthday"]'),
    ).not.toBeNull();
    expect(host.querySelector('[data-testid="profile-edit-name"]')).toBeNull();
  });

  it('keeps Save dim until the draft is both valid and changed', async () => {
    const { host, fixture } = await render();
    click(host, 'profile-row-name');
    fixture.detectChanges();

    const save = () =>
      host.querySelector<HTMLButtonElement>(
        '[data-testid="profile-sheet-save"]',
      );
    // Freshly seeded — valid, but nothing changed yet.
    expect(save()?.disabled).toBe(true);

    type(host, 'profile-first-name', 'A');
    fixture.detectChanges();
    expect(save()?.disabled).toBe(true); // changed, but too short

    type(host, 'profile-first-name', 'Ана');
    fixture.detectChanges();
    expect(save()?.disabled).toBe(false);
  });

  it('surfaces a domain validation error on blur and clears it once valid', async () => {
    const { host, fixture } = await render();
    click(host, 'profile-row-name');
    fixture.detectChanges();

    type(host, 'profile-first-name', 'A');
    host
      .querySelector('[data-testid="profile-first-name"]')
      ?.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    const error = host.querySelector(
      '[data-testid="profile-first-name-error"]',
    );
    expect(error).not.toBeNull();
    expect(error?.getAttribute('role')).toBe('alert');
    expect(
      host
        .querySelector('[data-testid="profile-first-name"]')
        ?.getAttribute('aria-invalid'),
    ).toBe('true');

    type(host, 'profile-first-name', 'Ана');
    fixture.detectChanges();
    expect(
      host.querySelector('[data-testid="profile-first-name-error"]'),
    ).toBeNull();
  });

  it('names a complete but refused birth date on blur, and stays quiet on an empty or partial one', async () => {
    const { host, fixture } = await render();
    click(host, 'profile-row-birthday');
    fixture.detectChanges();

    // The field's own blur payload, as it reaches the page.
    const field = fixture.debugElement.query(By.directive(UiDateField))
      .componentInstance as UiDateField;
    const error = () =>
      host
        .querySelector('[data-testid="profile-edit-birthday"] [role="alert"]')
        ?.textContent?.trim() ?? null;
    // Five years old on the pinned day (2026-01-01): under the age window.
    const tooYoung = {
      uiDateFieldFill: UiDateFieldFill.Complete,
      parts: { day: 5, month: 5, year: 2020 },
    } as const;

    field.uiBlurred.emit(tooYoung);
    fixture.detectChanges();
    expect(error()).toBe('IDENTITY_BIRTH_DATE_TOO_YOUNG');

    // A partial date is mid-typing — no red line.
    field.uiBlurred.emit({ uiDateFieldFill: UiDateFieldFill.Partial });
    fixture.detectChanges();
    expect(error()).toBeNull();

    field.uiBlurred.emit(tooYoung);
    fixture.detectChanges();
    expect(error()).toBe('IDENTITY_BIRTH_DATE_TOO_YOUNG');

    // An empty field is the untouched state — no red line either.
    field.uiBlurred.emit({ uiDateFieldFill: UiDateFieldFill.Empty });
    fixture.detectChanges();
    expect(error()).toBeNull();

    // A complete date inside the window clears it.
    field.uiBlurred.emit(tooYoung);
    fixture.detectChanges();
    field.uiBlurred.emit({
      uiDateFieldFill: UiDateFieldFill.Complete,
      parts: { day: 5, month: 5, year: 1990 },
    });
    fixture.detectChanges();
    expect(error()).toBeNull();
  });

  describe('words the age window with its figure — never a sentence missing its number', () => {
    /** Opens the birthday editor in `lang` with the shipped `errors` words loaded; answers its blur and its alert line. */
    async function birthdayEditor(lang: 'bg' | 'en') {
      const { host, fixture } = await render({ lang });
      const copy = profileCatalogue(lang).errors;
      TestBed.inject(TranslocoService).setTranslation({ errors: copy }, lang);
      click(host, 'profile-row-birthday');
      fixture.detectChanges();
      const field = fixture.debugElement.query(By.directive(UiDateField))
        .componentInstance as UiDateField;
      const blur = (year: number) => {
        field.uiBlurred.emit({
          uiDateFieldFill: UiDateFieldFill.Complete,
          parts: { day: 5, month: 5, year },
        });
        fixture.detectChanges();
      };
      const error = () =>
        host
          .querySelector('[data-testid="profile-edit-birthday"] [role="alert"]')
          ?.textContent?.trim() ?? null;
      return { copy, blur, error };
    }

    it.each(['bg', 'en'] as const)(
      'names the minimum age (16) for a too-young birth date, in %s',
      async (lang) => {
        const { copy, blur, error } = await birthdayEditor(lang);
        // Five years old on the pinned day (2026-01-01).
        blur(2020);
        expect(error()).toBe(
          copy.IDENTITY_BIRTH_DATE_TOO_YOUNG.replace('{{minAge}}', '16'),
        );
        expect(error()).toContain('16');
        expect(error()).not.toContain('{{');
      },
    );

    it.each(['bg', 'en'] as const)(
      'names the maximum age (120) for a too-old birth date, in %s',
      async (lang) => {
        const { copy, blur, error } = await birthdayEditor(lang);
        // 135 years old on the pinned day (2026-01-01).
        blur(1890);
        expect(error()).toBe(
          copy.IDENTITY_BIRTH_DATE_TOO_OLD.replace('{{maxAge}}', '120'),
        );
        expect(error()).toContain('120');
        expect(error()).not.toContain('{{');
      },
    );
  });

  it('saves a new name through updateProfile and closes the sheet', async () => {
    const { host, fixture, saved, settle } = await render();
    click(host, 'profile-row-name');
    fixture.detectChanges();

    type(host, 'profile-first-name', 'Ана');
    fixture.detectChanges();
    click(host, 'profile-sheet-save');
    await settle();

    expect(saved.length).toBe(1);
    expect(saved[0]?.firstName).toBe('Ана');
    // The last name travels as typed (untouched); the birth date is kept.
    expect(saved[0]?.lastName).toBe('Тестова');
    expect(saved[0]?.birthDate).toBeNull();
    expect(
      host.querySelector('[data-testid="profile-sheet-error"]'),
    ).toBeNull();
  });

  it('keeps the sheet open with the draft intact when the write fails', async () => {
    const { host, fixture, settle } = await render({ writeFails: true });
    click(host, 'profile-row-name');
    fixture.detectChanges();

    type(host, 'profile-first-name', 'Ана');
    fixture.detectChanges();
    click(host, 'profile-sheet-save');
    await settle();

    // Empty test catalog → the line falls back to the raw code it looked up.
    expect(
      host.querySelector('[data-testid="profile-sheet-error"]')?.textContent,
    ).toContain(AccountsErrorCode.UpdateProfileRepositoryFailure);
    expect(
      host.querySelector('[data-testid="profile-edit-name"]'),
    ).not.toBeNull();
    // The user's typing is never the price of a failed write.
    expect(
      host.querySelector<HTMLInputElement>('[data-testid="profile-first-name"]')
        ?.value,
    ).toBe('Ана');
  });

  it('refuses a bad photo before it reaches storage', async () => {
    const { host, fixture, uploads } = await render();
    const input = host.querySelector<HTMLInputElement>(
      '[data-testid="profile-photo-input"]',
    );
    const notAnImage = new File(['nope'], 'notes.txt', { type: 'text/plain' });
    Object.defineProperty(input, 'files', { value: [notAnImage] });
    input?.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(uploads.length).toBe(0);
    expect(
      host.querySelector('[data-testid="profile-photo-error"]'),
    ).not.toBeNull();
  });

  it('offers NO menu when there is no photo — the lone action is the button itself', async () => {
    const { host } = await render({ photoUrl: null });

    // HIG: burying a single primary action behind a menu is the thing
    // Apple names as "not an approach we encourage".
    expect(host.querySelector('ui-menu')).toBeNull();
    const pick = host.querySelector('[data-testid="profile-photo-pick"]');
    // The span carries the button styling — `uiButton` has no
    // `label[uiButton]` selector, so a bare label renders as naked text.
    expect(pick?.classList.contains('ui-button')).toBe(true);
    expect(pick?.getAttribute('data-button-style')).toBe('plain');
    // …holding the file input it opens (the button's file-picker form),
    // inside the label that makes a press on it open the picker.
    expect(pick?.querySelector(':scope > input[type="file"]')).not.toBeNull();
    expect(pick?.closest('label')).not.toBeNull();
  });

  it('offers a menu once a photo exists, with the destructive item last', async () => {
    const { host } = await render({ photoUrl: 'http://avatar/user_1.jpg' });

    expect(host.querySelector('ui-menu')).not.toBeNull();
    const trigger = host.querySelector('[data-testid="profile-photo-pick"]');
    // A quiet plain button, not a filled capsule — it must not out-shout
    // the portrait it serves.
    expect(trigger?.getAttribute('data-button-style')).toBe('plain');
    expect(trigger?.getAttribute('aria-haspopup')).toBe('menu');

    const items = Array.from(host.querySelectorAll('.ui-menu__item'));
    expect(items.length).toBe(2);
    expect(items[0]?.getAttribute('data-testid')).toBe('profile-photo-replace');
    expect(items.at(-1)?.getAttribute('data-role')).toBe('destructive');
  });

  describe('a linked barber — the photo is the shop’s (one photo per barber)', () => {
    const barber = (): User => ({
      ...user(),
      roles: [Role.Client, Role.Barber],
      linkedBarberId: BarberId.of('ivan'),
    });

    it('with a photo: ONE action, the picker itself — no menu, nothing to remove — and a note saying whose photo it is', async () => {
      const { host } = await render({
        profile: barber(),
        photoUrl: 'http://avatar/user_1.jpg',
      });

      expect(host.querySelector('ui-menu')).toBeNull();
      expect(
        host.querySelector('[data-testid="profile-photo-remove"]'),
      ).toBeNull();
      const pick = host.querySelector('[data-testid="profile-photo-pick"]');
      expect(pick?.textContent?.trim()).toBe('account.profile.photo.change');
      expect(
        pick?.closest('label')?.querySelector('input[type="file"]'),
      ).not.toBeNull();
      const note = host.querySelector(
        '[data-testid="profile-photo-barber-note"]',
      );
      expect(note?.textContent?.trim()).toBe(
        'account.profile.photo.barberNote',
      );
      // Centred under the portrait, as the picker above it is.
      expect(note?.getAttribute('data-text-alignment')).toBe('center');
    });

    it('without one: the same picker, worded «add», and the note', async () => {
      const { host } = await render({ profile: barber(), photoUrl: null });

      expect(
        host
          .querySelector('[data-testid="profile-photo-pick"]')
          ?.textContent?.trim(),
      ).toBe('account.profile.photo.add');
      expect(
        host.querySelector('[data-testid="profile-photo-barber-note"]'),
      ).not.toBeNull();
    });

    it('nobody else reads the note', async () => {
      const { host } = await render({ photoUrl: 'http://avatar/user_1.jpg' });

      expect(
        host.querySelector('[data-testid="profile-photo-barber-note"]'),
      ).toBeNull();
    });
  });

  it('removes the photo and falls back to the monogram without a confirmation step', async () => {
    const { host, fixture, removals, settle } = await render({
      photoUrl: 'http://avatar/user_1.jpg',
    });

    click(host, 'profile-photo-pick');
    fixture.detectChanges();
    click(host, 'profile-photo-remove');
    await settle();

    expect(removals).toEqual(['user_1']);
    // No confirm dialog stood between the tap and the deletion.
    expect(
      host.querySelector('[data-testid="profile-photo-error"]'),
    ).toBeNull();
    // The portrait is back to the monogram, so the menu is gone with it.
    expect(host.querySelector('ui-menu')).toBeNull();
    expect(
      host.querySelector('[data-testid="profile-photo-preview"] img'),
    ).toBeNull();
  });

  it('keeps the photo and reports the failure when removal fails', async () => {
    const { host, fixture, settle } = await render({
      photoUrl: 'http://avatar/user_1.jpg',
      removeResult: () =>
        Result.err(MediaError.transient('avatars/user_1/original')),
    });

    click(host, 'profile-photo-pick');
    fixture.detectChanges();
    click(host, 'profile-photo-remove');
    await settle();

    expect(
      host.querySelector('[data-testid="profile-photo-error"]')?.textContent,
    ).toContain(AccountsErrorCode.RemoveAvatarRemoveFailed);
    expect(host.querySelector('ui-menu')).not.toBeNull();
  });

  it('shows a skeleton while the snapshot loads and an honest line when there is none', async () => {
    const { host } = await render({ profile: null });

    expect(host.getAttribute('data-state')).toBe('empty');
    expect(host.querySelector('[data-testid="profile-empty"]')).not.toBeNull();
    expect(
      host.querySelector('[data-testid="profile-rows-personal"]'),
    ).toBeNull();
  });

  it('keeps the back link to /account/profile even with no profile to show', async () => {
    const { host } = await render({ profile: null });

    expect(host.querySelector('[data-testid="profile-empty"]')).not.toBeNull();
    const back = host.querySelector<HTMLAnchorElement>(
      '[data-testid="profile-personal-back"]',
    );
    expect(back).not.toBeNull();
    expect(back?.getAttribute('href')).toBe('/account/profile');
  });
});

describe('ClientProfile — a client may withdraw an existing photo grant', () => {
  /** Ада's own client record, nobody having asked yet. */
  const ADA: Customer = customerFixture({
    id: CustomerId.of('cus-ada'),
    userId: USER_ID,
    ...CustomerPhotoConsent.NONE,
  });

  const agreed = {
    ...ADA,
    ...CustomerPhotoConsent.recorded(
      PhotoConsent.Granted,
      utcMs('2026-01-01T00:00:00.000Z'),
      PhotoConsentSource.Staff,
    ),
  };
  async function personal(customer: Customer, readAs = false) {
    const result = await render({ customer, readAs, lang: 'bg' });
    for (const block of await result.fixture.getDeferBlocks()) {
      await block.render(DeferBlockState.Complete);
    }
    await result.settle();
    return result;
  }

  it('leaves initial consent to the in-person conversation', async () => {
    const { host } = await personal(ADA);

    expect(
      host.querySelector('[data-testid="profile-photo-consent"]'),
    ).toBeNull();
  });

  it('only withdraws for the caller and never offers to publish again', async () => {
    const { host, consents, settle } = await personal(agreed);
    const toggle = host.querySelector<HTMLButtonElement>(
      '[data-testid="profile-photo-consent-switch"]',
    );
    expect(toggle?.getAttribute('aria-checked')).toBe('true');
    toggle?.click();
    await settle();
    expect(consents).toMatchObject([
      { customerId: null, photoConsent: PhotoConsent.NotGiven },
    ]);
    expect(
      host.querySelector('[data-testid="profile-photo-consent-switch"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="profile-photo-withdrawn"]'),
    ).not.toBeNull();
  });

  it('never exposes a client consent action to a read-as session', async () => {
    const { host } = await personal(agreed, true);
    expect(host.querySelector('lib-photo-consent-section')).toBeNull();
  });
});
