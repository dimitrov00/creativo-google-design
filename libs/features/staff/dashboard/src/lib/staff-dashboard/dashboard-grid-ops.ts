import { signal, type Signal } from '@angular/core';
import type { TranslocoService } from '@jsverse/transloco';
import {
  type AppointmentId,
  BarberId,
  type LocalDate,
  type LocationId,
  type MinuteOfDay,
  type ServiceId,
  type UtcEpochMs,
} from '@core/primitives';
import type { ServiceCategory } from '@core/entities';
import { WallTime, type ShopNow } from '@core/components';
import {
  type BlockSavePlan,
  RosterSystem,
  VisitListSystem,
} from '@core/systems';
import type {
  CatalogContentService,
  CatalogWording,
  TeamCatalogService,
} from '@creativo/features/shared/catalog';
import type { ClientCardCatalog } from '@creativo/features/staff/client-card';
import {
  StaffDayStore,
  StaffView,
  type BarberDayLane,
} from '../staff-day.store';
import type {
  VisitEditorCommit,
  VisitEditorLibraryImage,
  VisitEditorVm,
} from '../visit-editor/staff-visit-editor';
import * as VisitSeed from '../visit-editor/visit-seed';
import type {
  GridColumn,
  GridCommit,
  GridEvent,
  OpenWindow,
  StaffTimeGrid,
} from '../time-grid/staff-time-grid';
import type { BreakEdit, BreakFlow } from './break-flow';
import {
  blockDropOf,
  blockKeyOf,
  breakKeyOf,
  DropRoute,
  dropRouteOf,
} from './grid-drop';
import type { ScheduleAccess } from './schedule-access';
import { startMinuteOf } from './staff-day-save';
import { chairColumnHead, dateColumnHead } from './staff-day-chrome.presenter';
import {
  agendaCardVm,
  wallClockLabel,
  type AgendaCardInput,
  type AgendaFlags,
} from './staff-day.presenter';
import {
  AgendaRow,
  type AgendaGroupVm,
  type AgendaItemVm,
  type DayRowVm,
  type LaneVm,
  type RunEntryVm,
  type StaffDayWords,
} from './staff-day.vm';

export function openWindowsOf(
  lanes: readonly BarberDayLane[],
): readonly OpenWindow[] {
  return RosterSystem.atWork(lanes).map((window) => ({
    startMinute: window.startMinutes,
    endMinute: window.endMinutes,
  }));
}

export function buildClientCardCatalog(input: {
  readonly catalog: CatalogContentService;
  readonly team: TeamCatalogService;
  readonly content: CatalogWording;
  readonly categories:
    | { readonly ok: true; readonly value: readonly ServiceCategory[] }
    | { readonly ok: false }
    | null;
  readonly locationCount: number;
}): ClientCardCatalog {
  const { catalog, team, content, categories, locationCount } = input;
  return {
    serviceName: (id: ServiceId) => {
      const service = catalog.findAnyService(id);
      return service === undefined ? null : content.text(service.name);
    },
    serviceCoverSrc: (id: ServiceId) => catalog.coverUrl(id) ?? null,
    serviceCategory: (id: ServiceId) => {
      const service = catalog.findAnyService(id);
      if (service === undefined || categories === null || !categories.ok) {
        return null;
      }
      const category = categories.value.find(
        (entry) => entry.id === service.categoryId,
      );
      return category === undefined
        ? null
        : { id: category.id, name: content.text(category.name) };
    },
    barberName: (id: BarberId) => {
      const barber = team.findTeamBarber(id);
      return barber === undefined ? null : content.text(barber.name);
    },
    barberAvatarSrc: (id: BarberId) =>
      team.findTeamBarberVm(id)?.avatarSrc ?? null,
    barberIds: () => team.currentBarbers().map((entry) => entry.id),
    locationName: (id: LocationId) => {
      const location = catalog.locations().find((entry) => entry.id === id);
      return location === undefined
        ? null
        : content.text(location.shortName ?? location.name);
    },
    locationCoverSrc: () => null,
    locationCount,
    locationTimeZone: (id: LocationId) =>
      catalog.locations().find((entry) => entry.id === id)?.timeZone ?? null,
  };
}

export function buildVisitLibraryImages(
  catalog: CatalogContentService,
  content: CatalogWording,
): readonly VisitEditorLibraryImage[] {
  const seen = new Set<string>();
  const images: VisitEditorLibraryImage[] = [];
  for (const vm of catalog.allServiceVms()) {
    const label = content.text(vm.name);
    for (const url of [vm.coverSrc, ...vm.gallery]) {
      if (!url || seen.has(url)) continue;
      seen.add(url);
      images.push({ id: `${vm.id}:${images.length}`, url, path: url, label });
    }
  }
  return images;
}

export function buildGridColumns(input: {
  readonly view: StaffView;
  readonly dayKey: LocalDate | null;
  readonly todayKey: LocalDate | null;
  readonly shopNow: ShopNow | null;
  readonly cells: readonly {
    readonly dayKey: LocalDate;
    readonly lanes: readonly BarberDayLane[];
  }[];
  readonly visibleDays: readonly LocalDate[];
  readonly scope: BarberId | null;
  readonly locale: string;
  readonly scopeOptions: readonly {
    readonly id: BarberId;
    readonly avatarSrc: string | null;
  }[];
  readonly barberNameOf: (id: BarberId) => string;
  readonly eventsFor: (
    lane: BarberDayLane,
    localDate: LocalDate,
    shopNow: ShopNow | null,
    attribute: boolean,
  ) => readonly GridEvent[];
}): readonly GridColumn[] {
  const {
    view,
    dayKey,
    todayKey,
    shopNow,
    cells,
    visibleDays,
    scope,
    locale,
    scopeOptions,
    barberNameOf,
    eventsFor,
  } = input;

  if (view === StaffView.Day) {
    const cell = cells.find((entry) => entry.dayKey === dayKey);
    return (cell?.lanes ?? []).map((lane) => ({
      ...chairColumnHead(
        lane.barberId,
        barberNameOf(lane.barberId),
        dayKey === todayKey,
        scopeOptions.find((option) => option.id === lane.barberId)?.avatarSrc ??
          null,
      ),
      events:
        cell === undefined ? [] : eventsFor(lane, cell.dayKey, shopNow, false),
      open: openWindowsOf([lane]),
    }));
  }

  return cells
    .filter((cell) => visibleDays.includes(cell.dayKey))
    .map((cell) => ({
      ...dateColumnHead(cell.dayKey, cell.dayKey === todayKey, locale),
      events: cell.lanes
        .filter((lane) =>
          RosterSystem.worksDay(lane.rostered.length, lane.appointments.length),
        )
        .flatMap((lane) =>
          eventsFor(lane, cell.dayKey, shopNow, scope === null),
        )
        .sort((a, b) => a.startMinute - b.startMinute),
      open: openWindowsOf(cell.lanes),
    }));
}

export function buildAgendaGroups(input: {
  readonly lanes: readonly LaneVm[];
  readonly dayKey: LocalDate | null;
  readonly shopNow: ShopNow | null;
  readonly nowUtcMs: UtcEpochMs;
  readonly blocksShown: boolean;
  readonly freeTimeShown: boolean;
  readonly agendaFlags: AgendaFlags;
  readonly words: StaffDayWords;
  readonly lang: string;
  readonly locale: string;
}): readonly AgendaGroupVm[] {
  const {
    lanes,
    dayKey,
    shopNow,
    nowUtcMs,
    blocksShown,
    freeTimeShown,
    agendaFlags,
    words,
    lang,
    locale,
  } = input;

  const items = lanes
    .flatMap((lane) => lane.entries)
    .filter((entry) => {
      if (entry.agendaRow === AgendaRow.Block) return blocksShown;
      if (entry.agendaRow !== AgendaRow.Gap) return true;
      return freeTimeShown;
    });

  if (dayKey === null) return [];
  const card: AgendaCardInput = {
    flags: agendaFlags,
    words,
    nowUtcMs,
    lang,
  };
  const byStart = new Map<MinuteOfDay, RunEntryVm[]>();
  for (const item of items) {
    const minute = startMinuteOf(item);
    const bucket = byStart.get(minute);
    if (bucket) bucket.push(item);
    else byStart.set(minute, [item]);
  }

  return [...byStart.entries()]
    .sort(([a], [b]) => a - b)
    .map(([startMinutes, group]) => ({
      key: String(startMinutes),
      timeLabel: wallClockLabel(dayKey, startMinutes, locale),
      startMinutes,
      past:
        shopNow !== null &&
        VisitListSystem.hasStarted(WallTime.of(dayKey, startMinutes), shopNow),
      items: [...group]
        .sort((a, b) => {
          if (a.agendaRow !== b.agendaRow) {
            return a.agendaRow === AgendaRow.Visit ? -1 : 1;
          }
          return a.agendaRow === AgendaRow.Visit &&
            b.agendaRow === AgendaRow.Visit
            ? a.barberName.localeCompare(b.barberName)
            : 0;
        })
        .map((entry): AgendaItemVm =>
          entry.agendaRow === AgendaRow.Visit
            ? { ...entry, card: agendaCardVm(entry, card) }
            : entry,
        ),
    }));
}

export interface DashboardGridOpsDeps {
  readonly store: StaffDayStore;
  readonly breakFlow: BreakFlow;
  readonly gates: ScheduleAccess;
  readonly transloco: TranslocoService;
  readonly grid: Signal<StaffTimeGrid | undefined>;
  readonly gridColumns: Signal<readonly GridColumn[]>;
  readonly homeOf: (id: BarberId) => LocationId | null;
  readonly shopOfChair: (barberId: BarberId) => LocationId | null;
  readonly visitRowOf: (rowKey: string) => DayRowVm | undefined;
  readonly editorVmOf: (row: DayRowVm) => VisitEditorVm | null;
  readonly openVisitSheet: (row: DayRowVm) => void;
  readonly setNotice: (message: string | null) => void;
  readonly offerUndoOf: (
    message: string,
    inverse: () => Promise<boolean>,
  ) => void;
  readonly setSavingVisit: (id: AppointmentId | null) => void;
  readonly saveFromEditor: (
    appointmentId: AppointmentId,
    commit: VisitEditorCommit,
    row: DayRowVm | null,
    vm?: VisitEditorVm | null,
  ) => Promise<boolean>;
}

export function createDashboardGridOps(deps: DashboardGridOpsDeps) {
  /** A drop the sheet must decide — the sheet it opens drafts it. */
  const droppedTime = signal<GridCommit | null>(null);

  function putDown(): void {
    droppedTime.set(null);
    deps.grid()?.releaseLift();
  }

  async function runBreak(edit: BreakEdit): Promise<boolean> {
    const answer = await deps.breakFlow.edit(edit);
    if (!answer.saved && deps.store.absenceError() !== null) {
      deps.setNotice(deps.transloco.translate('staff.day.blockFailed'));
    }
    if (answer.saved && answer.undo !== null) {
      deps.offerUndoOf(
        deps.transloco.translate(
          edit.to === null ? 'staff.day.breakRemoved' : 'staff.day.undo.saved',
        ),
        answer.undo,
      );
    }
    return answer.saved;
  }

  async function dropBreak(commit: GridCommit): Promise<void> {
    const edit = deps.breakFlow.moveOf(commit, deps.homeOf);
    if (edit === null) return putDown();
    deps.grid()?.setDown();
    if (!(await runBreak(edit))) deps.grid()?.releaseLift();
  }

  async function saveBlockDrop(
    move: BlockSavePlan,
    back: BlockSavePlan,
  ): Promise<void> {
    deps.grid()?.setDown();
    if (await deps.store.saveBlocks(move)) {
      deps.offerUndoOf(deps.transloco.translate('staff.day.undo.saved'), () =>
        deps.store.saveBlocks(back),
      );
    } else {
      deps.grid()?.releaseLift();
    }
  }

  function dropBlock(
    commit: GridCommit,
    key: NonNullable<ReturnType<typeof blockKeyOf>>,
  ): void {
    const events = deps.gridColumns().flatMap((column) => column.events);
    const from = events.find((event) => event.id === commit.id);
    const day = `block:${key.barberId}:${key.localDate}:`;
    const drop =
      from === undefined
        ? null
        : blockDropOf({
            ...key,
            from,
            to: commit,
            others: events.filter(
              (event) => event.id !== commit.id && event.id.startsWith(day),
            ),
            locationId: deps.shopOfChair(key.barberId),
          });
    if (drop?.route === DropRoute.Refuse) {
      deps.setNotice(deps.transloco.translate('staff.day.blockOnBlock'));
    }
    if (drop?.move && drop.back) void saveBlockDrop(drop.move, drop.back);
    else putDown();
  }

  async function saveDrop(
    row: DayRowVm,
    vm: VisitEditorVm,
    commit: GridCommit,
  ): Promise<void> {
    deps.grid()?.setDown();
    deps.setSavingVisit(row.appointmentId);
    try {
      const saved = VisitSeed.snapshotCommitOf(vm, commit);
      if (!(await deps.saveFromEditor(row.appointmentId, saved, row, vm))) {
        deps.grid()?.releaseLift();
      }
    } finally {
      deps.setSavingVisit(null);
    }
  }

  function dropOnGrid(commit: GridCommit): void {
    const key = blockKeyOf(commit.id);
    if (key !== null) {
      dropBlock(commit, key);
      return;
    }
    if (breakKeyOf(commit.id) !== null) {
      void dropBreak(commit);
      return;
    }
    const row = deps.visitRowOf(commit.id);
    const vm = row === undefined ? null : deps.editorVmOf(row);
    const lane = deps.store
      .lanes()
      .find((entry) => entry.barberId === vm?.chairId);
    const blocks = lane === undefined ? [] : [...lane.blocks, ...lane.breaks];
    const route =
      vm === null ? DropRoute.Stay : dropRouteOf(vm, blocks, commit);
    if (row === undefined || vm === null || route === DropRoute.Stay) {
      putDown();
    } else if (route === DropRoute.Save) {
      void saveDrop(row, vm, commit);
    } else {
      droppedTime.set(commit);
      deps.openVisitSheet(row);
    }
  }

  return {
    droppedTime,
    dropOnGrid,
    runBreak,
    putDown,
  };
}
