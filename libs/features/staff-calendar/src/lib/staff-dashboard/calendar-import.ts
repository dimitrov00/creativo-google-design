import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  type ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  type BarberId,
  ClientOperationId,
  type LocationId,
} from '@creativo/domains/foundation/primitives';
import {
  DayExceptionsEdit,
  type DayExceptionsCall,
  type DayExceptionsRequest,
} from '@creativo/domains/scheduling/components';
import {
  CalendarFileSystem,
  CalendarImportSystem,
} from '@creativo/domains/scheduling/systems';
import { Callables } from '@creativo/domains/contracts/ports';
import { GATEWAY_PORTS, ID_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiModalSheet } from '@creativo/ui/presentation';
import { UiChoiceMenu } from '@creativo/ui/selection-and-input';
import { StaffDayStore } from '../staff-day.store';
import { calendarLabel } from './calendar-import.presenter';

export type CalendarSource = {
  readonly barberId: BarberId;
  readonly locationId: LocationId;
  readonly handle: FileSystemFileHandle;
};
type Picker = Window & {
  showOpenFilePicker?: (options: {
    multiple: false;
    types: { accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle[]>;
};
type Row = DayExceptionsRequest.CalendarRange;
type Review = {
  readonly request: DayExceptionsRequest.Calendar;
  readonly result: DayExceptionsCall.CalendarReview;
};

/** File contents stay in the local read scope. A review always targets a single named chair. */
@Component({
  selector: 'lib-calendar-import',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './calendar-import.html',
  styleUrl: './calendar-import.css',
  imports: [
    TranslocoDirective,
    UiForegroundStyleDirective,
    UiTextDirective,
    UiListRow,
    UiListGroup,
    UiStack,
    UiButton,
    UiModalSheet,
    UiChoiceMenu,
  ],
})
export class CalendarImportSheet {
  readonly chairs = input.required<
    readonly {
      readonly id: BarberId;
      readonly label: string;
      readonly avatarSrc?: string | null;
    }[]
  >();
  readonly initial = input.required<BarberId>();
  readonly homeOf = input.required<(barberId: BarberId) => LocationId | null>();
  readonly locale = input.required<string>();
  readonly closed = output<boolean>();
  readonly source = model<CalendarSource | null>(null);
  private readonly browser: Picker | null = inject(DOCUMENT).defaultView;
  protected readonly canLink =
    typeof this.browser?.showOpenFilePicker === 'function';
  protected readonly linked = computed(() => {
    const current = this.source();
    return current &&
      current.barberId === this.chair() &&
      current.locationId === this.homeOf()(current.barberId)
      ? current
      : null;
  });
  private checked: CalendarSource | null = null;
  private readonly gateway = inject(GATEWAY_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly store = inject(StaffDayStore);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly picked = signal<BarberId | null>(null);
  protected readonly options = computed(() =>
    this.chairs().map(({ id, label, avatarSrc }) => ({
      avatarSrc: avatarSrc ?? null,
      id,
      label,
      testId: 'calendar-chair-' + id,
    })),
  );
  protected readonly chair = computed(
    () =>
      this.chairs().find(
        (item) => item.id === (this.picked() ?? this.initial()),
      )?.id ?? null,
  );
  protected readonly zone = computed(() => {
    const id = this.chair();
    return id ? this.store.zoneAt()(this.homeOf()(id)) : null;
  });
  protected readonly choosing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly review = signal<Review | null>(null);
  protected readonly unchanged = computed(() => {
    const preview = this.review();
    return (
      !!preview &&
      CalendarImportSystem.same(
        preview.request.calendarRanges,
        preview.result.currentRanges,
      )
    );
  });
  protected readonly label = (row: Row) => calendarLabel(row, this.locale());

  protected select(id: string) {
    if (this.busy()) return;
    this.review.set(null);
    this.error.set(null);
    this.picked.set(this.chairs().find((item) => item.id === id)?.id ?? null);
  }

  protected forget(): void {
    if (this.busy()) return;
    this.source.set(null);
    this.checked = null;
    this.review.set(null);
    this.error.set(null);
  }

  protected async connect(refresh: boolean) {
    if (this.busy()) return;
    const barberId = this.chair();
    const locationId = barberId && this.homeOf()(barberId);
    if (!barberId || !locationId || !this.browser?.showOpenFilePicker) return;
    this.review.set(null);
    this.error.set(null);
    this.busy.set(true);
    const previous = this.source();
    let source = this.linked();
    try {
      if (!refresh) {
        const [handle] = await this.browser.showOpenFilePicker({
          multiple: false,
          types: [{ accept: { 'text/calendar': ['.ics'] } }],
        });
        if (!handle || this.destroy.destroyed) return;
        source = { barberId, locationId, handle };
      }
      if (!source || this.source() !== previous) return;
      const file = await source.handle.getFile();
      if (
        this.destroy.destroyed ||
        this.source() !== previous ||
        barberId !== this.chair() ||
        locationId !== this.homeOf()(barberId)
      )
        return;
      this.busy.set(false);
      await this.preview(file, source, refresh);
      if (
        !this.destroy.destroyed &&
        this.review() &&
        this.source() === previous
      )
        this.source.set(source);
    } catch (error) {
      if (
        this.destroy.destroyed ||
        (error instanceof DOMException && error.name === 'AbortError')
      )
        return;
      if (refresh && this.source() === previous) this.source.set(null);
      this.checked = null;
      this.error.set('staff.calendar.unavailable');
    } finally {
      this.busy.set(false);
    }
  }

  protected async preview(
    file: File | null,
    linked: CalendarSource | null = null,
    refresh = false,
  ) {
    if (this.busy()) return;
    this.review.set(null);
    this.error.set(null);
    this.checked = linked;
    const barberId = this.chair();
    const locationId = barberId && this.homeOf()(barberId);
    const today = this.store.shopNowAt()(locationId)?.localDate;
    const zone = this.zone();
    if (!barberId || !locationId || !zone || !today) {
      this.error.set('staff.calendar.failed');
      return;
    }
    this.busy.set(true);
    try {
      const calendarRanges =
        file === null
          ? []
          : file.size > CalendarFileSystem.maxBytes
            ? null
            : CalendarFileSystem.read(await file.text(), {
                today,
                zone,
                linkedRefresh: refresh && linked !== null,
              });
      if (this.destroy.destroyed) return;
      if (calendarRanges === null) {
        this.error.set('staff.calendar.invalid');
      } else if (file && !calendarRanges.length && !refresh) {
        this.error.set('staff.calendar.empty');
      } else {
        const request: DayExceptionsRequest.Calendar = {
          dayExceptionsEdit: DayExceptionsEdit.Calendar,
          barberId,
          locationId,
          calendarRanges,
          previousRanges: null,
        };
        const result = await this.call(request);
        if (!result || !('currentRanges' in result))
          this.error.set('staff.calendar.failed');
        else this.review.set({ request, result });
      }
    } catch {
      this.error.set('staff.calendar.failed');
    } finally {
      this.busy.set(false);
      if (!this.destroy.destroyed)
        afterNextRender(() => this.stage()?.nativeElement.focus(), {
          injector: this.injector,
        });
    }
  }

  protected async confirm() {
    const preview = this.review();
    if (
      !preview ||
      this.busy() ||
      this.unchanged() ||
      preview.result.conflictDays.length
    )
      return;
    this.busy.set(true);
    this.error.set(null);
    try {
      if (this.checked) {
        const link = this.checked;
        const today = this.store.shopNowAt()(link.locationId)?.localDate;
        const zone = this.zone();
        if (this.linked() !== link) {
          this.review.set(null);
          this.error.set('staff.calendar.unavailable');
          return;
        }
        let text: string | null;
        try {
          const file = await link.handle.getFile();
          if (this.destroy.destroyed || this.linked() !== link) return;
          text =
            file.size <= CalendarFileSystem.maxBytes ? await file.text() : null;
        } catch {
          if (this.destroy.destroyed) return;
          if (this.linked() === link) this.source.set(null);
          this.checked = null;
          this.review.set(null);
          this.error.set('staff.calendar.unavailable');
          return;
        }
        const fresh =
          today && zone && text
            ? CalendarFileSystem.read(text, {
                today,
                zone,
                linkedRefresh: preview.request.calendarRanges.length === 0,
              })
            : null;
        if (this.destroy.destroyed) return;
        if (
          this.linked() !== link ||
          !fresh ||
          !CalendarImportSystem.same(fresh, preview.request.calendarRanges)
        ) {
          this.review.set(null);
          this.error.set('staff.calendar.sourceChanged');
          return;
        }
      }
      const saved = await this.call({
        ...preview.request,
        previousRanges: preview.result.currentRanges,
      });
      if (saved && !('currentRanges' in saved)) {
        if (this.linked() && this.checked !== this.linked())
          this.source.set(null);
        this.closed.emit(true);
      } else this.error.set('staff.calendar.changed');
    } catch {
      this.error.set('staff.calendar.changed');
    } finally {
      this.busy.set(false);
    }
  }

  private async call(
    request: DayExceptionsRequest.Calendar,
  ): Promise<DayExceptionsCall.Saved | null> {
    const operationId = ClientOperationId.parse(this.ids.nextId());
    if (
      !operationId.ok ||
      request.barberId !== this.chair() ||
      request.locationId !== this.homeOf()(request.barberId)
    )
      return null;
    const response = await this.gateway.callableClient(
      Callables.SetDayExceptions,
    )({
      ...request,
      operationId: operationId.value,
    });
    return response.ok && response.value.barberIds[0] === this.chair()
      ? response.value
      : null;
  }
}
