import { computed, signal, type Signal } from '@angular/core';
import {
  BarberId,
  EndMinute,
  LocalDate,
  type LocationId,
  MinuteOfDay,
  TrackMinute,
} from '@creativo/domains/foundation/primitives';
import {
  RosterSystem,
  ScheduleExceptionSystem,
} from '@creativo/domains/scheduling/systems';
import { StaffDayStore, StaffView } from '../staff-day.store';
import type {
  BlockEditorCommit,
  BlockEditorRange,
  BlockEditorVm,
} from '../block-editor/staff-block-editor';
import type { VisitEditorBarberOption } from '../visit-editor/staff-visit-editor';
import type { BreakEdit, BreakFlow } from './break-flow';
import { blockLaneOf } from './block-lane';
import { blockKeyOf } from './grid-drop';
import type { ScheduleAccess } from './schedule-access';
import { minuteRangeOf } from './staff-day-save';
import type { StaffDayWords } from './staff-day.vm';
import { ALL_DAY_MORE_KEY, type LaneVm } from './staff-day.vm';

/** The block sheet's default range, 12:00–13:00 — two minutes of every day. */
const NOON = MinuteOfDay.ofProven(12 * 60);
const ONE_PM = EndMinute.ofProven(13 * 60);

export interface DashboardBlockSheetDeps {
  readonly store: StaffDayStore;
  readonly breakFlow: BreakFlow;
  readonly gates: ScheduleAccess;
  readonly dayWords: Signal<StaffDayWords>;
  readonly lanes: Signal<readonly LaneVm[]>;
  readonly scopeOptions: Signal<
    readonly { readonly id: BarberId; readonly name: string }[]
  >;
  readonly blockChairs: Signal<readonly VisitEditorBarberOption[]>;
  readonly createChair: () => BarberId | null;
  readonly toneOf: (id: string) => number;
  readonly homeOf: (id: BarberId) => LocationId | null;
  readonly shopOfChair: (barberId: BarberId) => LocationId | null;
  readonly presentOnly: () => void;
  readonly openDay: (dayKey: LocalDate) => void;
  readonly draftVisitOn: (range: BlockEditorRange) => void;
  readonly runBreak: (edit: BreakEdit) => Promise<boolean>;
}

export function createDashboardBlockSheet(deps: DashboardBlockSheetDeps) {
  /** The block being drafted or edited, or `null`. */
  const blockEdit = signal<{
    readonly blockId: string | null;
    readonly barberIds: readonly BarberId[];
    readonly dayKey?: LocalDate;
    readonly allDay: boolean;
    readonly startMinute: TrackMinute;
    readonly endMinute: TrackMinute;
  } | null>(null);

  /** The chair the block sheet is aimed at. */
  const blockLaneId = computed(() => blockEdit()?.barberIds[0] ?? null);

  /**
   * The day the block sheet's DRAFT is on — `null` while it sits on the
   * shown day.
   */
  const blockDraftDay = signal<LocalDate | null>(null);

  function onBlockDayChanged(dayKey: LocalDate): void {
    blockDraftDay.set(dayKey);
    deps.store.probeDay(dayKey);
  }

  /** Arms the day-wide lift (two taps to clear a whole day off). */
  const blockLiftArmed = signal(false);

  function offOn(barberId: BarberId | undefined, dayKey: LocalDate): boolean {
    if (barberId === undefined) return false;
    const lane = deps.store
      .cellFor(dayKey)
      ?.lanes.find((entry) => entry.barberId === barberId);
    return lane !== undefined && RosterSystem.offAllDay(lane);
  }

  const blockEditorVm = computed<BlockEditorVm | null>(() => {
    const edit = blockEdit();
    if (edit === null) return null;
    const shownDay = deps.store.dayKey();
    if (shownDay === null) return null;
    const openedDay = edit.dayKey ?? shownDay;
    const frameDay = blockDraftDay() ?? openedDay;
    return {
      blockId: edit.blockId,
      barberIds: edit.barberIds,
      dayKey: openedDay,
      allDay: edit.allDay,
      startMinute: edit.startMinute,
      endMinute: edit.endMinute,
      lanes: deps.scopeOptions().map((option) =>
        blockLaneOf({
          barberId: option.id,
          frameDay,
          shownDay,
          lanes: deps.lanes(),
          storeLanes: deps.store.lanes(),
          cell: deps.store.cellFor(frameDay),
          tone: deps.toneOf(option.id),
          words: deps.dayWords(),
        }),
      ),
      now: deps.store.shopNow(),
      dayIsOff: offOn(edit.barberIds[0], openedDay),
      liftArmed: blockLiftArmed(),
      acting: deps.store.absencePending(),
    };
  });

  function openBlockSheet(
    barberId: BarberId,
    range?: {
      readonly startMinute: TrackMinute;
      readonly endMinute: TrackMinute;
    },
  ): void {
    if (!deps.gates.blocks(barberId)) return;
    deps.presentOnly();
    blockLiftArmed.set(false);
    blockEdit.set({
      blockId: null,
      barberIds: [barberId],
      allDay: false,
      startMinute: range?.startMinute ?? NOON,
      endMinute: range?.endMinute ?? ONE_PM,
    });
  }

  function closeBlockSheet(): void {
    blockLiftArmed.set(false);
    blockEdit.set(null);
    blockDraftDay.set(null);
    deps.store.probeDay(null);
  }

  async function convertBlockFromEditor(
    range: BlockEditorRange,
  ): Promise<void> {
    if (range.dayKey !== (blockEdit()?.dayKey ?? deps.store.dayKey())) return;
    const lifted = minuteRangeOf(range.startMinute, range.endMinute);
    if (lifted === null) return;
    const done = await deps.store.clearBlock(
      range.barberId,
      lifted,
      range.dayKey,
    );
    if (!done) return;
    deps.draftVisitOn(range);
  }

  function openRestDay(
    barberId: BarberId,
    dayKey: LocalDate | null = deps.store.dayKey(),
  ): void {
    if (dayKey === null) return;
    openBlockSheet(barberId);
    blockEdit.update((edit) =>
      edit === null
        ? null
        : { ...edit, blockId: `day:${barberId}`, allDay: true, dayKey },
    );
    if (dayKey !== deps.store.dayKey()) onBlockDayChanged(dayKey);
  }

  function openAllDayEntry(pick: {
    readonly columnId: string;
    readonly key: string;
  }): void {
    if (pick.key === ALL_DAY_MORE_KEY) {
      const day = LocalDate.parse(pick.columnId);
      if (day.ok) deps.openDay(day.value);
      return;
    }
    const barberId = BarberId.of(pick.key);
    if (deps.store.view() === StaffView.Day) {
      openRestDay(barberId, deps.store.dayKey());
      return;
    }
    const day = LocalDate.parse(pick.columnId);
    if (day.ok) openRestDay(barberId, day.value);
  }

  function openAllDay(columnId: string): void {
    const shownDay = deps.store.dayKey();
    if (shownDay === null) return;
    const isChair = deps.store.view() === StaffView.Day;
    const barberId = isChair
      ? BarberId.of(columnId)
      : deps.gates.aimed(deps.createChair(), deps.blockChairs());
    if (barberId === null) return;
    let dayKey = shownDay;
    if (!isChair) {
      const day = LocalDate.parse(columnId);
      if (!day.ok) return;
      dayKey = day.value;
    }
    openBlockSheet(barberId);
    blockEdit.update((edit) =>
      edit === null ? null : { ...edit, allDay: true, dayKey },
    );
    if (dayKey !== shownDay) onBlockDayChanged(dayKey);
  }

  function openBlock(blockKey: string): void {
    if (!deps.gates.edits(blockKey)) return;
    const edit = deps.breakFlow.editOf(blockKey, deps.homeOf);
    if (edit !== null) {
      deps.presentOnly();
      void deps.runBreak(edit);
      return;
    }
    const key = blockKeyOf(blockKey);
    if (key === null || !deps.store.visibleDays().includes(key.localDate))
      return;
    const start = MinuteOfDay.of(Number(blockKey.split(':').at(-1)));
    if (!start.ok) return;
    const lane = deps.store
      .cellFor(key.localDate)
      ?.lanes.find((entry) => entry.barberId === key.barberId);
    const interval = lane?.blocks.find(
      (block) => block.startMinutes === start.value,
    );
    if (lane === undefined || interval === undefined) return;
    deps.presentOnly();
    blockLiftArmed.set(false);
    blockEdit.set({
      blockId: blockKey,
      dayKey: key.localDate,
      barberIds: [lane.barberId],
      allDay: false,
      startMinute: interval.startMinutes,
      endMinute: interval.endMinutes,
    });
  }

  async function commitBlock(commit: BlockEditorCommit): Promise<void> {
    const edit = blockEdit();
    if (edit === null) return;
    const shownDay = edit.dayKey ?? deps.store.dayKey();
    if (shownDay === null) return;
    if (commit.standing !== null) {
      const lift =
        edit.blockId === null
          ? null
          : minuteRangeOf(edit.startMinute, edit.endMinute);
      const from = edit.barberIds[0];
      if (lift !== null && from !== undefined) {
        if (!(await deps.store.clearBlock(from, lift, shownDay))) return;
      }
      if (await deps.breakFlow.stand(commit, deps.homeOf)) {
        closeBlockSheet();
      }
      return;
    }
    const plan = ScheduleExceptionSystem.blockSavePlan({
      editing: edit.blockId !== null,
      opened: edit,
      openedRange: minuteRangeOf(edit.startMinute, edit.endMinute),
      shownDay,
      saved: commit,
      savedRange: minuteRangeOf(commit.startMinute, commit.endMinute),
      homeOf: (barberId) => deps.shopOfChair(barberId),
    });
    if (await deps.store.saveBlocks(plan)) closeBlockSheet();
  }

  async function liftFromEditor(): Promise<void> {
    const edit = blockEdit();
    if (edit === null) return;
    const dayKey = edit.dayKey ?? deps.store.dayKey();
    const barberId = edit.barberIds[0];
    if (barberId === undefined || dayKey === null) return;
    const wholeDay = ScheduleExceptionSystem.liftsWholeDay(
      edit.allDay,
      offOn(barberId, dayKey),
    );
    if (wholeDay) {
      if (!blockLiftArmed()) {
        blockLiftArmed.set(true);
        return;
      }
      const done = await deps.store.clearBlock(barberId, null, dayKey);
      blockLiftArmed.set(false);
      if (done) closeBlockSheet();
      return;
    }
    const range = minuteRangeOf(edit.startMinute, edit.endMinute);
    if (range === null) return;
    const done = await deps.store.clearBlock(barberId, range, dayKey);
    if (done) closeBlockSheet();
  }

  return {
    blockEdit,
    blockLaneId,
    blockDraftDay,
    blockLiftArmed,
    blockEditorVm,
    onBlockDayChanged,
    openBlockSheet,
    convertBlockFromEditor,
    openRestDay,
    openAllDayEntry,
    openAllDay,
    openBlock,
    closeBlockSheet,
    commitBlock,
    liftFromEditor,
  };
}
