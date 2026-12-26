import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EnvironmentProviders, Injectable } from '@angular/core';
import {
  Translation,
  TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, of } from 'rxjs';
import {
  APPOINTMENT_READ_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  COURSE_BODY_READ_PORTS,
  COURSE_READ_PORTS,
  DEFAULT_LOCATION_PORTS,
  INBOX_PORTS,
  LOCATION_LOAD_PORTS,
  PROFILE_PORTS,
  PROGRAM_IMAGE_RESOLVE_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { EnrollmentStatus } from '@creativo/domains/marketing/components';
import type { Course, CourseBody } from '@creativo/domains/marketing/entities';
import { Result } from '@creativo/domains/foundation/primitives';
import type { CourseReadPorts } from '@creativo/domains/marketing/ports';
import {
  courseOf,
  memoryCourseBodyReadPorts,
  memoryCourseReadPorts,
  memoryProgramsWorld,
} from '@creativo/domains/marketing/testing';
import { locationFixture } from '@creativo/domains/booking/testing';
import { memoryAppointmentReadPorts } from '@creativo/domains/scheduling/testing';
import {
  memoryAuthSessionPorts,
  memoryProfilePorts,
} from '@creativo/domains/identity/testing';
import {
  memoryAvatarPorts,
  memoryClockPorts,
  textFixture,
} from '@creativo/domains/contracts/testing';
import {
  memoryCatalogReadPorts,
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { memoryInboxPorts } from '@creativo/domains/notifications/testing';
import { LanguageService } from '@creativo/features/shared/shell';
import { MarketingCourses } from './marketing-courses';

function course(id: string, enrollmentStatus: EnrollmentStatus): Course {
  return courseOf(id, { enrollmentStatus });
}

/**
 * The app's own `programs.status` words for `lang` — read, never re-typed, so
 * the badge cases pin the catalogue's words (E-17, translated by OR-53).
 * Every other key renders as itself.
 */
function programStatusWords(lang: string): Translation {
  const file = resolve(
    __dirname,
    `../../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
  );
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
  const catalogue = JSON.parse(readFileSync(file, 'utf8')) as {
    readonly programs: { readonly status: Translation };
  };
  return { programs: { status: catalogue.programs.status } };
}

@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(lang: string): Observable<Translation> {
    return of(programStatusWords(lang));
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

/**
 * The page's read over the memory double (`enrollmentStatus in` the asked
 * statuses, `sortOrder` then id), every list of statuses it asks for
 * recorded in `asked`.
 */
function recordedCourseReads(
  courses: readonly Course[],
  asked: (readonly EnrollmentStatus[] | null)[],
): CourseReadPorts {
  const reads = memoryCourseReadPorts(memoryProgramsWorld({ courses }));
  return {
    observeCourses: (statuses) => {
      asked.push(statuses);
      return reads.observeCourses(statuses);
    },
  };
}

async function configure(
  courses: readonly Course[],
  asked: (readonly EnrollmentStatus[] | null)[] = [],
  courseBodies: readonly CourseBody[] = [],
): Promise<ComponentFixture<MarketingCourses>> {
  await TestBed.configureTestingModule({
    imports: [MarketingCourses],
    providers: [
      provideRouter([]),
      ...provideTestI18n(),
      // The site header's menu links only the landing sections drawn.
      { provide: CATALOG_PORTS, useValue: memoryCatalogReadPorts() },
      {
        provide: COURSE_READ_PORTS,
        useValue: recordedCourseReads(courses, asked),
      },
      // The descriptions, read when a course is opened.
      {
        provide: COURSE_BODY_READ_PORTS,
        useValue: memoryCourseBodyReadPorts(
          memoryProgramsWorld({ courseBodies }),
        ),
      },
      // A description's pictures, by id.
      {
        provide: PROGRAM_IMAGE_RESOLVE_PORTS,
        useValue: {
          resolveProgramImage: async (programId: string, imageId: string) =>
            Result.ok(`https://media.test/${programId}/${imageId}`),
        },
      },
      // An anonymous visitor: the session double's default principal.
      { provide: AUTH_SESSION_PORTS, useValue: memoryAuthSessionPorts() },
      // The shared header's account circle reads its photo off the
      // session identity — no avatar for an anonymous visitor.
      { provide: AVATAR_PORTS, useValue: memoryAvatarPorts() },
      // The shared session model behind that chrome reads the profile.
      { provide: PROFILE_PORTS, useValue: memoryProfilePorts(new Map()) },
      // …and its menu counts upcoming visits.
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
      // The shell reads the injected clock (the menu's day, the footer's year).
      { provide: CLOCK_PORTS, useValue: memoryClockPorts() },
    ],
  }).compileComponents();

  return TestBed.createComponent(MarketingCourses);
}

describe('MarketingCourses', () => {
  it('defaults to the Open tab and shows its empty state when nothing is open', async () => {
    const fixture = await configure([
      course('course_1', EnrollmentStatus.Upcoming),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('[data-testid="courses-empty"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="courses-list"]')).toBeNull();
    // The design system's empty state (≙ ContentUnavailableView): its
    // Instagram action stands apart from the copy as its `uiActions`.
    expect(
      host.querySelector(
        '[data-testid="courses-empty"] ui-empty-state a[uiactions][href*="instagram"]',
      ),
    ).not.toBeNull();
    // Its description under the headline is secondary ink, as careers' is.
    expect(
      host
        .querySelector('[data-testid="courses-empty"] ui-empty-state p[uitext]')
        ?.getAttribute('data-foreground-style'),
    ).toBe('secondary');
  });

  it('switches to the Upcoming tab and lists upcoming courses', async () => {
    const fixture = await configure([
      course('course_1', EnrollmentStatus.Upcoming),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    (
      host.querySelector(
        '[data-testid="courses-tab-upcoming"]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    const list = host.querySelector('[data-testid="courses-list"]');
    expect(list).not.toBeNull();
    expect(list?.querySelectorAll('button[uilistrow]').length).toBe(1);
  });

  it('lists open courses on the default tab', async () => {
    const asked: (readonly EnrollmentStatus[] | null)[] = [];
    const fixture = await configure(
      [
        course('course_1', EnrollmentStatus.Open),
        course('course_2', EnrollmentStatus.Upcoming),
      ],
      asked,
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const list = host.querySelector('[data-testid="courses-list"]');
    expect(list?.querySelectorAll('button[uilistrow]').length).toBe(1);
    // The row's two lines wrap (≙ a List row's VStack), a stacked label: a
    // long description is never clipped mid-word.
    const row = list?.querySelector('button[uilistrow]');
    expect(row?.hasAttribute('data-label-wraps')).toBe(true);
    expect(row?.getAttribute('data-alignment')).toBe('leading');
    // One read, open and upcoming courses — a closed one is never asked for.
    expect(asked).toEqual([[EnrollmentStatus.Open, EnrollmentStatus.Upcoming]]);
  });

  it('badges an open course with an accent tone', async () => {
    const fixture = await configure([
      course('course_1', EnrollmentStatus.Open),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const badge = host.querySelector(
      '[data-testid="courses-list"] button[uilistrow] [uibadge]',
    );
    expect(badge?.getAttribute('data-tone')).toBe('accent');
  });

  // OR-53: the stored status is SCREAMING (`UPCOMING`); the badge prints the
  // catalogue's sentence-case word, in today's tone.
  it('badges an upcoming course "Upcoming" with a warning tone', async () => {
    const fixture = await configure([
      course('course_1', EnrollmentStatus.Upcoming),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    (
      host.querySelector(
        '[data-testid="courses-tab-upcoming"]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    const badge = host.querySelector(
      '[data-testid="courses-list"] button[uilistrow] [uibadge]',
    );
    expect(badge?.textContent?.trim()).toBe('Upcoming');
    expect(badge?.getAttribute('data-tone')).toBe('warning');
  });

  it('prints the badge text "Open" for an open course', async () => {
    const fixture = await configure([
      course('course_1', EnrollmentStatus.Open),
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const badge = host.querySelector(
      '[data-testid="courses-list"] button[uilistrow] [uibadge]',
    );
    expect(badge?.textContent?.trim()).toBe('Open');
  });

  it('prints the badge words in bg, agreeing with «курс» (OR-53)', async () => {
    const fixture = await configure([
      course('course_1', EnrollmentStatus.Open),
      course('course_2', EnrollmentStatus.Upcoming),
    ]);
    // The shell's language service applies its own default when the chrome
    // first creates it, so it is booted first and bg is applied after it.
    TestBed.inject(LanguageService);
    TestBed.inject(TranslocoService).setActiveLang('bg');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    const badge = () =>
      host.querySelector(
        '[data-testid="courses-list"] button[uilistrow] [uibadge]',
      );
    expect(badge()?.textContent?.trim()).toBe('Отворен');

    (
      host.querySelector(
        '[data-testid="courses-tab-upcoming"]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(badge()?.textContent?.trim()).toBe('Предстоящ');
  });

  /** The page with its first course tapped, and its description answered. */
  async function openFirstCourse(
    fixture: ComponentFixture<MarketingCourses>,
  ): Promise<HTMLElement> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLElement>('[data-testid="courses-course"]')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return host;
  }

  it('opens a course’s sheet on its words, when it starts and the ways to answer', async () => {
    const fixture = await configure([
      courseOf('course_1', {
        title: textFixture('Fading', 'Фейд'),
        description: textFixture('Six weeks', 'Шест седмици'),
        startsLabel: textFixture('Spring 2026', 'Пролет 2026'),
      }),
    ]);
    const host = await openFirstCourse(fixture);

    const sheet = host.querySelector('[data-testid="contact-sheet"]');
    expect(sheet?.querySelector('h2')?.textContent?.trim()).toBe('Fading');
    expect(
      sheet
        ?.querySelector('[data-testid="contact-sheet-when"]')
        ?.textContent?.trim(),
    ).toBe('Spring 2026');
    expect(
      sheet
        ?.querySelector('[data-testid="contact-sheet-summary"]')
        ?.textContent?.trim(),
    ).toBe('Six weeks');
    expect(
      sheet?.querySelectorAll('[data-testid^="contact-link-"]').length,
    ).toBeGreaterThan(0);
    // No description stored: none is drawn.
    expect(host.querySelector('[data-testid="contact-sheet-body"]')).toBeNull();
  });

  it('draws the opened course’s description, read then, with its pictures', async () => {
    const stored = courseOf('course_1');
    const fixture = await configure(
      [stored],
      [],
      [
        {
          id: stored.id,
          body: textFixture(
            '# What you learn\n\n![The chair](act-0123_1600x900)',
            '# Какво учиш\n\n![Столът](act-0123_1600x900)',
          ),
        },
      ],
    );
    const host = await openFirstCourse(fixture);

    const body = host.querySelector('[data-testid="contact-sheet-body"]');
    expect(body?.querySelector('[role="heading"]')?.textContent?.trim()).toBe(
      'What you learn',
    );
    expect(body?.querySelector('img')?.getAttribute('src')).toBe(
      `https://media.test/${stored.id}/act-0123_1600x900`,
    );
  });
});
