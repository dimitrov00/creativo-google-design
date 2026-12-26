import { ContactSheetComponent } from '@creativo/features/catalog-browser';
import { programDescription } from '@creativo/features/catalog-browser/description';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { EnrollmentStatus } from '@creativo/domains/marketing/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import type { Course } from '@creativo/domains/marketing/entities';
import { Tag } from '@creativo/domains/foundation/primitives';
import { ProgramsSystem } from '@creativo/domains/marketing/systems';
import {
  COURSE_BODY_READ_PORTS,
  COURSE_READ_PORTS,
} from '@creativo/infrastructure/port-tokens';
import {
  SiteFooterComponent,
  SiteHeaderComponent,
} from '@creativo/features/shell';
import { UiBadge, UiBadgeTone, UiSkeleton } from '@creativo/ui/status';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiChip } from '@creativo/ui/selection-and-input';
import {
  UiIcon,
  UiFrameDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiStack,
  UiCard,
  UiListGroup,
  UiListRow,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';
import { UiEmptyState } from '@creativo/ui/patterns';

import { LoadSlice, LoadState } from '@creativo/shared/view-state';
import { localeFor } from '@creativo/infrastructure/i18n';
import { courseSheetVm } from './marketing-courses.presenter';

type CoursesTab =
  typeof EnrollmentStatus.Open | typeof EnrollmentStatus.Upcoming;

/**
 * What the page lists — every course but a closed one (index #11's `in`
 * filter): the statuses in dictionary order, kept by the rule's one home
 * (`ProgramsSystem.isEnrollmentOpenOrUpcoming`).
 */
const LISTED_STATUSES: readonly EnrollmentStatus[] = Tag.values(
  EnrollmentStatus,
).filter((status) => ProgramsSystem.isEnrollmentOpenOrUpcoming(status));

const INSTAGRAM_URL = 'https://instagram.com/creativo.barbershop';

const STATUS_TONES = {
  [EnrollmentStatus.Open]: 'accent',
  [EnrollmentStatus.Upcoming]: 'warning',
  [EnrollmentStatus.Closed]: 'neutral',
} as const satisfies Record<EnrollmentStatus, UiBadgeTone>;

/** `/courses` — public browse page for open/upcoming courses, replacing
 *  the landing courses teaser's Instagram-only CTA. Same shape as
 *  `MarketingCareers` (one live read, `COURSE_READ_PORTS`, open and
 *  upcoming courses) plus a client-side tab split (Open/Upcoming),
 *  hand-rolled with `ui-chip` exactly like `client-appointments`'
 *  list/calendar toggle — no dedicated tabs primitive exists in the design
 *  system yet. A tapped course opens its sheet — its words, when it
 *  starts and the ways to answer — and reads its description then
 *  (`COURSE_BODY_READ_PORTS`, one document), drawn under them. Chrome is
 *  the real site header/footer, solid (`uiOverHero=false`). */
@Component({
  selector: 'cr-marketing-courses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ContactSheetComponent,
    SiteFooterComponent,
    SiteHeaderComponent,
    TranslocoDirective,
    UiBadge,
    UiButton,
    UiCard,
    UiChip,
    UiEmptyState,
    UiFrameDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiSectionHeader,
    UiSkeleton,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './marketing-courses.html',
  styleUrl: './marketing-courses.css',
  host: { 'data-testid': 'courses-page' },
})
export class MarketingCourses {
  private readonly courses = inject(COURSE_READ_PORTS);
  private readonly transloco = inject(TranslocoService);
  private readonly title = inject(Title);

  protected readonly instagramUrl = INSTAGRAM_URL;
  /** The course the sheet is open for; `null` while it is shut. */
  private readonly opened = signal<Course | null>(null);
  /** The open course's description and its pictures' addresses. */
  protected readonly description = programDescription(
    inject(COURSE_BODY_READ_PORTS).loadCourseBody,
  );
  /** The active UI language — the sheet re-words on a switch. */
  private readonly lang = toSignal(this.transloco.langChanges$, {
    initialValue: this.transloco.getActiveLang(),
  });
  /** The dictionary, for the template's tab chips (never bare literals). */
  protected readonly EnrollmentStatus = EnrollmentStatus;
  /** The dictionary, for the template's `@case`s (never bare literals). */
  protected readonly LoadState = LoadState;
  protected readonly tab = signal<CoursesTab>(EnrollmentStatus.Open);

  private readonly result = toSignal(
    this.courses.observeCourses(LISTED_STATUSES),
    { initialValue: undefined },
  );

  protected readonly state = computed<LoadSlice<readonly Course[]>>(() => {
    const result = this.result();
    if (result === undefined) return LoadSlice.loading;
    if (!result.ok) return LoadSlice.failed;
    return LoadSlice.ready(result.value);
  });

  protected readonly visibleCourses = computed<readonly Course[]>(() => {
    const state = this.state();
    if (state.loadState !== LoadState.Ready) return [];
    return state.data.filter(
      (course) => course.enrollmentStatus === this.tab(),
    );
  });

  constructor() {
    this.title.setTitle('Courses · Creativo');
  }

  protected setTab(next: CoursesTab): void {
    this.tab.set(next);
  }

  /** The active language's string, through the one rule (`localeFor`): the default for an unknown one. */
  protected text(localized: LocalizedText): string {
    return LocalizedText.pick(
      localized,
      localeFor(this.transloco.getActiveLang()),
    );
  }

  /** The open course as its sheet prints it; `null` while it is shut. */
  protected readonly contactFor = computed(() => {
    const course = this.opened();
    return course === null
      ? null
      : courseSheetVm({
          course,
          body: this.description.body(),
          lang: this.lang(),
          fallbackHref: this.instagramUrl,
        });
  });

  /**
   * A course tapped: its sheet opens at once on its words and the ways to
   * answer, and its description is read — one document, only now.
   */
  protected open(course: Course): void {
    this.opened.set(course);
    this.description.open(course.id);
  }

  /** The sheet has left. */
  protected close(): void {
    this.opened.set(null);
    this.description.close();
  }

  protected statusTone(enrollmentStatus: EnrollmentStatus): UiBadgeTone {
    // eslint-disable-next-line security/detect-object-injection -- closed union.
    return STATUS_TONES[enrollmentStatus];
  }
}
