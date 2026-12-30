import {
  DestroyRef,
  Injectable,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { combineLatest, map, startWith, switchMap } from 'rxjs';
import type {
  Course,
  Position,
  ShopEvent,
} from '@creativo/domains/marketing/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  attachProgramImage,
  reorderCourses,
  reorderPositions,
  toggleCourseEnrollment,
  togglePositionStatus,
  writeCourse,
  writeCourseBody,
  writePosition,
  writePositionBody,
  writeShopEvent,
  writeShopEventBody,
} from '@creativo/domains/marketing/pipelines';
import type { ProgramId } from '@creativo/domains/marketing/components';
import {
  CourseId,
  EventId,
  PositionId,
  Result,
  type LocationId,
  type ProgramImageId,
} from '@creativo/domains/foundation/primitives';
import { ProgramImageSystem } from '@creativo/domains/marketing/systems';
import { AccountStateService } from '@creativo/features/session';
import { Role } from '@creativo/domains/identity/components';
import {
  CATALOG_PORTS,
  CLOCK_PORTS,
  DEFAULT_LOCATION_PORTS,
  ID_PORTS,
  LOCATION_LOAD_PORTS,
  PROGRAM_IMAGE_CALL_PORTS,
  PROGRAM_IMAGE_RESOLVE_PORTS,
  PROGRAMS_PORTS,
  READ_AS_SESSION_PORTS,
  STAGED_UPLOAD_PORTS,
} from '@creativo/infrastructure/ports';
import { downscaleImage } from '@creativo/infrastructure/browser';

/** A read that answered with a list: neither unanswered nor failed. */
const isListed = (read: readonly unknown[] | null | undefined): boolean =>
  read !== undefined && read !== null;

/**
 * Which list `/admin/programs` shows — the page's field `tab`, the ONLY
 * source of these strings (Law 1). Internal: the tab chips' test ids
 * (`admin-tab-positions` …) are written out in the template, never built
 * from a value, so nothing outside this lib observes the spelling.
 */
export const ProgramsTab = {
  /** The careers positions. */
  Positions: 'POSITIONS',
  /** The courses. */
  Courses: 'COURSES',
  /** The shop events. */
  Events: 'EVENTS',
} as const;
export type ProgramsTab = (typeof ProgramsTab)[keyof typeof ProgramsTab];

/**
 * Page-scoped store for `/admin/programs` — the three live lists, the
 * shops the forms pick from, and one save per kind. Component-provided,
 * not root: nothing outside this screen needs admin content-management
 * state.
 *
 * Programs content stays a rules-guarded admin write (D9(b)), so each save
 * is a browser pipeline of `@creativo/domains/<owner>/pipelines` over the programs suite: it
 * reads the stored document on an update (and, for an event, the shop
 * whose zone places it), lets `ProgramsSystem` judge the form, and writes
 * the flat entity whole. The page reads the save's answer: the entity, or
 * the refusals it words (`errors.<errorCode>`, OR-38).
 */
@Injectable()
export class AdminProgramsStore {
  private readonly programs = inject(PROGRAMS_PORTS);
  private readonly catalog = inject(CATALOG_PORTS);
  private readonly locations = inject(LOCATION_LOAD_PORTS);
  private readonly defaultLocation = inject(DEFAULT_LOCATION_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly staging = inject(STAGED_UPLOAD_PORTS);
  private readonly imageCalls = inject(PROGRAM_IMAGE_CALL_PORTS);
  private readonly imageReads = inject(PROGRAM_IMAGE_RESOLVE_PORTS);
  private readonly account = inject(AccountStateService);
  private readonly actingAs = inject(READ_AS_SESSION_PORTS, { optional: true });
  private readonly readAs = this.actingAs
    ? toSignal(this.actingAs.observeReadAs())
    : null;
  readonly canPublishArticles = computed(
    () =>
      this.readAs?.() === null &&
      this.account.roles()?.includes(Role.Admin) === true,
  );

  /**
   * The id a NEW role, course or event will take, drawn the moment it
   * needs one — its first picture goes into a folder named after it before
   * the thing is saved — and used by that save; `null` while no new thing
   * has asked. One, since one sheet is open at a time.
   */
  private draftKey: string | null = null;
  /** A new thing takes the id its pictures' folder already carries. */
  private readonly draftIds = {
    nextId: (): string => this.draftKey ?? this.ids.nextId(),
  };

  /** Every picture address this page has learned, by the picture's id. */
  private readonly addresses = signal<ReadonlyMap<string, string>>(new Map());
  /** The addresses made here for a picture just picked — released with the page. */
  private readonly previews: string[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const preview of this.previews) URL.revokeObjectURL(preview);
    });
  }

  /** The instant splitting upcoming from past events — read ONCE, at construction, never rolling (F4-8). */
  private readonly nowUtcMs = inject(CLOCK_PORTS).nowUtcMs();

  /** The three saves, one per kind — each the browser pipeline itself. */
  readonly submitPosition = writePosition({
    ...this.programs,
    ...this.draftIds,
  });
  readonly submitCourse = writeCourse({ ...this.programs, ...this.draftIds });
  readonly submitEvent = writeShopEvent({
    ...this.programs,
    ...this.locations,
    ...this.defaultLocation,
    ...this.draftIds,
  });
  /** A thing's description, judged and saved whole — or removed when blank. */
  readonly submitPositionBody = writePositionBody(this.programs);
  readonly submitCourseBody = writeCourseBody(this.programs);
  readonly submitEventBody = writeShopEventBody(this.programs);
  /** A thing's description, read once when its sheet opens. */
  readonly loadPositionBody = this.programs.loadPositionBody;
  readonly loadCourseBody = this.programs.loadCourseBody;
  readonly loadEventBody = this.programs.loadEventBody;

  /** A picture's address by its id, for the editor; `null` until it is known. */
  readonly imageSource = computed(() => {
    const addresses = this.addresses();
    return (imageId: string): string | null => addresses.get(imageId) ?? null;
  });

  /** The id a new role will be saved under — the same one until {@link forgetDraft}. */
  draftPositionId(): PositionId {
    return PositionId.of(this.drafted());
  }

  /** The id a new course will be saved under, as {@link draftPositionId}. */
  draftCourseId(): CourseId {
    return CourseId.of(this.drafted());
  }

  /** The id a new event will be saved under, as {@link draftPositionId}. */
  draftEventId(): EventId {
    return EventId.of(this.drafted());
  }

  private drafted(): string {
    this.draftKey ??= this.ids.nextId();
    return this.draftKey;
  }

  /** Another form opened: the next new thing draws an id of its own. */
  forgetDraft(): void {
    this.draftKey = null;
  }

  /**
   * A picture for a description: sized for the page here
   * (`ProgramImageSystem.LONG_EDGE`), then `attachProgramImage` — checked,
   * staged under the signed-in account and handed to the server. Once it
   * lands the editor shows it from the bytes already in hand.
   */
  async uploadProgramImage(
    programId: ProgramId,
    file: Blob,
  ): Promise<Result<ProgramImageId, PipelineError | null>> {
    const userId = this.account.userId();
    if (userId === null) return Result.err(null);
    const sized = await downscaleImage(file, ProgramImageSystem.LONG_EDGE);
    const answer = await attachProgramImage({
      ...this.staging,
      ...this.imageCalls,
      ...this.ids,
    })({
      userId,
      programId,
      image: sized.image,
      mediaWidth: sized.width,
      mediaHeight: sized.height,
    });
    if (!answer.ok) return answer;
    const preview = URL.createObjectURL(sized.image);
    this.previews.push(preview);
    this.learn(answer.value.imageId, preview);
    return Result.ok(answer.value.imageId);
  }

  /** The addresses of a stored description's pictures, each asked once. */
  async resolveProgramImages(
    programId: ProgramId,
    imageIds: readonly ProgramImageId[],
  ): Promise<void> {
    await Promise.all(
      imageIds
        .filter((imageId) => !this.addresses().has(imageId))
        .map(async (imageId) => {
          const address = await this.imageReads.resolveProgramImage(
            programId,
            imageId,
          );
          if (address.ok) this.learn(imageId, address.value);
        }),
    );
  }

  private learn(imageId: ProgramImageId, address: string): void {
    this.addresses.update((known) => new Map(known).set(imageId, address));
  }

  /** A list's new order, as arranged: only the places that changed are written. */
  readonly reorderPositions = reorderPositions(this.programs);
  readonly reorderCourses = reorderCourses(this.programs);
  readonly togglePositionStatus = togglePositionStatus(this.programs);
  readonly toggleCourseEnrollment = toggleCourseEnrollment(this.programs);

  /** Bumped by {@link retry}: each bump is a fresh set of listeners. */
  private readonly attempt = signal(0);
  private readonly attempts = toObservable(this.attempt);

  /**
   * Every role, `sortOrder` order, as the read answered: `undefined` until
   * its first answer (and again until a retry's fresh listener answers — a
   * retry that kept showing the failure it is retrying would look dead),
   * `null` on a failed read.
   */
  private readonly positionsRead = toSignal(
    this.attempts.pipe(
      switchMap(() =>
        this.programs.observePositions(null).pipe(
          map((result): readonly Position[] | null =>
            result.ok ? result.value : null,
          ),
          startWith(undefined),
        ),
      ),
    ),
    { initialValue: undefined },
  );

  /** Every course, `sortOrder` order, as the read answered (as `positionsRead`). */
  private readonly coursesRead = toSignal(
    this.attempts.pipe(
      switchMap(() =>
        this.programs.observeCourses(null).pipe(
          map((result): readonly Course[] | null =>
            result.ok ? result.value : null,
          ),
          startWith(undefined),
        ),
      ),
    ),
    { initialValue: undefined },
  );

  /**
   * The upcoming events (soonest first, every one) followed by the past
   * ones (latest first, the latest 24), as the reads answered: `null` when
   * EITHER side fails to read (F4-8).
   */
  private readonly eventsRead = toSignal(
    this.attempts.pipe(
      switchMap(() =>
        combineLatest([
          this.programs.observeEvents({
            nowUtcMs: this.nowUtcMs,
            upcoming: true,
          }),
          this.programs.observeEvents({
            nowUtcMs: this.nowUtcMs,
            upcoming: false,
          }),
        ]).pipe(
          map(([upcoming, past]): readonly ShopEvent[] | null =>
            upcoming.ok && past.ok ? [...upcoming.value, ...past.value] : null,
          ),
          startWith(undefined),
        ),
      ),
    ),
    { initialValue: undefined },
  );

  /**
   * Each list's read FAILED (answered with no list) — what the page says,
   * with its «Опитай пак», in place of a tab that would stand blank.
   */
  readonly positionsFailed = computed(() => this.positionsRead() === null);
  readonly coursesFailed = computed(() => this.coursesRead() === null);
  readonly eventsFailed = computed(() => this.eventsRead() === null);

  /** The list of `tab` could not be read (as {@link positionsFailed}). */
  failedOn(tab: ProgramsTab): boolean {
    switch (tab) {
      case ProgramsTab.Positions:
        return this.positionsFailed();
      case ProgramsTab.Courses:
        return this.coursesFailed();
      case ProgramsTab.Events:
        return this.eventsFailed();
    }
  }

  /**
   * Read every list again, from scratch — the page's «Опитай пак». A live
   * query that failed for good has stopped listening, so the only way back
   * is a new listener.
   */
  retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  /** Every role, `sortOrder` order; empty until the first answer and on a failed read. */
  readonly positions = computed(
    (): readonly Position[] => this.positionsRead() ?? [],
  );

  /** Every course, `sortOrder` order; empty until the first answer and on a failed read. */
  readonly courses = computed(
    (): readonly Course[] => this.coursesRead() ?? [],
  );

  /** The events, upcoming then past; empty until both answer and when either fails. */
  readonly events = computed(
    (): readonly ShopEvent[] => this.eventsRead() ?? [],
  );

  /**
   * Each list has ANSWERED with what it holds — not before its first
   * answer, not on a failed read — so an empty one is truly empty and the
   * page may say so.
   */
  readonly positionsListed = computed(() => isListed(this.positionsRead()));
  readonly coursesListed = computed(() => isListed(this.coursesRead()));
  readonly eventsListed = computed(() => isListed(this.eventsRead()));

  /**
   * The ACTIVE shops, `sortOrder` order — what the event's «Салон» menu and
   * the role's shop chips offer (OR-37, OR-42). The read as it answered,
   * the failure kept: `undefined` until the first answer.
   */
  readonly shops = toSignal(this.catalog.observeLocations(), {
    initialValue: undefined,
  });

  /**
   * The stored shops the active list does not hold, each read once by id
   * (OR-37, OR-42): a hidden shop answers its body, a deleted one `null`.
   * A failed read leaves its id out of the answer, so its option claims
   * neither.
   */
  async loadShops(
    ids: readonly LocationId[],
  ): Promise<ReadonlyMap<LocationId, ShopLocation | null>> {
    const answers = await Promise.all(
      ids.map(
        async (id) => [id, await this.locations.loadLocation(id)] as const,
      ),
    );
    const out = new Map<LocationId, ShopLocation | null>();
    for (const [id, answer] of answers) {
      if (answer.ok) out.set(id, answer.value);
    }
    return out;
  }
}
