import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type { AppointmentId } from '@creativo/domains/foundation/primitives';
import {
  VisitList,
  VisitListStyle,
  VisitPerspective,
  type VisitSectionVm,
} from '@creativo/features/visit-browser';
import {
  type SearchSheetInput,
  type searchMatches,
  searchSections,
} from './staff-search.presenter';

const ROWS_PER_FRAME = 1;
const SMALL_RESULT = 3;

/** Appending a visit updates only the list. The sheet, search bar, calendar
 * and suggestions need no change detection on each frame of a broad query. */
@Component({
  selector: 'lib-staff-search-results',
  imports: [VisitList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lib-visit-list
      [sections]="results()"
      [attr.aria-busy]="rendering() ? 'true' : null"
      [perspective]="VisitPerspective.Staff"
      [listStyle]="VisitListStyle.Plain"
      [interactive]="true"
      testIdPrefix="staff-search"
      (openRow)="openRow.emit($event)"
    />
  `,
})
export class StaffSearchResults {
  readonly searchInput = input.required<SearchSheetInput>();
  readonly matches = input.required<ReturnType<typeof searchMatches>>();
  readonly openRow = output<AppointmentId>();
  protected readonly VisitPerspective = VisitPerspective;
  protected readonly VisitListStyle = VisitListStyle;

  // Only a new query starts at the top. Window refreshes keep the same
  // prefix so the user's scrolled position and focused button survive.
  private readonly query = computed(() => this.searchInput().query);
  private readonly rowLimit = linkedSignal({
    source: this.query,
    // Keep an expensive first card out of the scan's change-detection
    // cycle. A narrow query can still be selected immediately by keyboard.
    computation: () => 0,
  });
  protected readonly rendering = computed(
    () => this.matches().shown > Math.max(SMALL_RESULT, this.rowLimit()),
  );
  protected readonly results = linkedSignal({
    source: () => ({
      input: this.searchInput(),
      matches: this.matches(),
      limit: this.rowLimit(),
    }),
    computation: (
      { input, matches, limit },
      previous,
    ): readonly VisitSectionVm[] =>
      searchSections(
        input,
        matches,
        matches.shown <= SMALL_RESULT ? SMALL_RESULT : limit,
        previous?.source.matches === matches && previous.source.input === input
          ? previous.value
          : [],
      ),
  });

  constructor() {
    effect((onCleanup) => {
      if (!this.rendering()) return;
      const count = this.rowLimit();
      // Angular schedules the next render for the frame after this one.
      // Let a newer query cancel work before constructing another row.
      const frame = requestAnimationFrame(() =>
        this.rowLimit.set(count + ROWS_PER_FRAME),
      );
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }
}
