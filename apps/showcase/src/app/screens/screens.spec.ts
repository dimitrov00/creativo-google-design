import { Injectable, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type Route,
  Router,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  type Translation,
  type TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { firstValueFrom, of } from 'rxjs';
import {
  AnalyticsComparison,
  AnalyticsSpan,
} from '@creativo/domains/analytics/components';
import {
  BookingLifecycle,
  CancellationReason,
} from '@creativo/domains/booking/components';
import {
  NotificationPayload,
  NotificationTopic,
} from '@creativo/domains/notifications/components';
import {
  CompanionAction,
  CompanionMode,
  CompanionStyle,
} from '@creativo/domains/loyalty/components';
import { CompanionSystem } from '@creativo/domains/loyalty/systems';
import { Callables } from '@creativo/domains/contracts/ports';
import { AccessErrorCode } from '@creativo/domains/identity/errors';
import { StaffPolicy } from '@creativo/domains/team/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { StaffPolicySystem } from '@creativo/domains/team/systems';
import {
  ANALYTICS_CALL_PORTS,
  STAFF_PERMISSIONS_PORTS,
  TEAM_ADMIN_PORTS,
} from '@creativo/infrastructure/ports';
import {
  AuditResourceId,
  ClientOperationId,
  NotificationId,
  type UserId,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { ANALYTICS_FIXTURE_BARBERS } from '@creativo/domains/analytics/testing';
import { at } from '@creativo/domains/booking/testing';
import { sequentialIds } from '@creativo/domains/contracts/testing';
import { appRoutes } from '@creativo/features/routes';
import { CATALOG } from '@creativo/showcase/catalog/navigation';
import { appRoutes as showcaseRoutes } from '../app.routes';
import { frameWorld } from './frame/frame.config';
import { framePorts } from './frame/frame-ports';
import {
  type FrameShop,
  callerOf,
  openFrameShop,
  tabSaves,
} from './frame/frame-shop';
import { ShopJournal } from './world/shop-journal';
import { inboxOf, inboxPath } from './world/shop-inbox';
import { SHOWCASE_CLOCK } from './world/showcase-clock';
import { JOURNEYS, actsUpTo, journeyPath } from './journeys';
import { SCREENS, screenOf, screenPath } from './screens';
import { DataState, FrameSettings, Persona } from './world/frame-settings';
import { SHOP_ACTS, type ShopAct, actsNamed } from './world/shop-acts';
import { SHOP_SERVER, expireOffers } from './world/shop-server';
import { loyaltyOf, tablesOf } from './world/shop-store';

/**
 * EVERY PAGE OF THE APP HAS ITS SCREEN — the app's pages held to the
 * showcase the way its elements are (`pnpm ui:index:check`). A route that
 * loads a page owes a row in `screens.ts`; the row must still name a
 * route, open for every person it lists, and stand in the catalogue.
 */

/** The app's routes that load a page: not a redirect, not the `admin` door. The `**` catch-all is one: the not-found page. */
const PAGE_ROUTES: readonly Route[] = appRoutes.filter(
  (route) => route.loadComponent !== undefined || route.component !== undefined,
);

const pathsOf = (routes: readonly Route[]) =>
  routes.map((route) => route.path ?? '');

/**
 * Whether `url` is an address of the route `path` (`staff/analytics/:card`).
 * The catch-all `**` owns only an address no other page route answers, so
 * its sample cannot quietly be a real page's.
 */
function opens(path: string, url: string): boolean {
  if (path === '**') {
    return PAGE_ROUTES.every(
      (route) => route.path === '**' || !opens(route.path ?? '', url),
    );
  }
  const wanted = path === '' ? [] : path.split('/');
  const given = url.split('?')[0]?.split('/').filter(Boolean) ?? [];
  return (
    wanted.length === given.length &&
    wanted.every(
      (segment, at) => segment.startsWith(':') || segment === given[at],
    )
  );
}

/** Words are not under test here: every key reads as itself. */
@Injectable()
class NoWords implements TranslocoLoader {
  getTranslation(): ReturnType<TranslocoLoader['getTranslation']> {
    return of({} as Translation);
  }
}

/** A phone's shop, as the frame opens it: the acts before it replayed, its saves kept to itself. */
function shopFor(
  persona: Persona,
  data: DataState,
  before: readonly ShopAct[] = [],
): Promise<FrameShop> {
  return openFrameShop(
    { ...FrameSettings.DEFAULT, persona, data },
    {
      before,
      ids: { nextId: sequentialIds('spec-call-operation') },
      journal: null,
    },
  );
}

/** The router of the app over the world of `settings`, as the frame boots it. */
async function boot(
  url: string,
  persona: Persona,
  data: DataState,
  before: readonly ShopAct[] = [],
): Promise<{ landed: string; harness: RouterTestingHarness }> {
  const settings = { ...FrameSettings.DEFAULT, persona, data };
  const shop = await shopFor(persona, data, before);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(appRoutes, withComponentInputBinding()),
      ...provideTransloco({
        config: {
          availableLangs: ['bg', 'en'],
          defaultLang: 'bg',
          missingHandler: { logMissingKey: false },
        },
        loader: NoWords,
      }),
      ...frameWorld(settings, shop),
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  return { landed: TestBed.inject(Router).url, harness };
}

describe('the app’s screens', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('gives every page of the app a screen', () => {
    expect(
      pathsOf(PAGE_ROUTES).filter(
        (path) => !SCREENS.some((screen) => screen.route === path),
      ),
    ).toEqual([]);
  });

  it('names only routes that load a page, each once', () => {
    const routes = pathsOf(PAGE_ROUTES);
    expect(
      SCREENS.filter((screen) => !routes.includes(screen.route)).map(
        (screen) => screen.slug,
      ),
    ).toEqual([]);
    const named = SCREENS.map((screen) => screen.route);
    expect(named.filter((route, at) => named.indexOf(route) !== at)).toEqual(
      [],
    );
    const slugs = SCREENS.map((screen) => screen.slug);
    expect(slugs.filter((slug, at) => slugs.indexOf(slug) !== at)).toEqual([]);
  });

  it('opens each screen at an address of its own route, for someone, in some state', () => {
    expect(
      SCREENS.filter(
        (screen) =>
          !opens(screen.route, screen.url) ||
          screen.personas.length === 0 ||
          screen.data.length === 0,
      ).map((screen) => screen.slug),
    ).toEqual([]);
  });

  it('lists every screen in the catalogue, each with its showcase route', () => {
    const listed = (
      CATALOG.find((group) => group.id === 'screens')?.entries ?? []
    ).map((entry) => entry.path);
    const routed = showcaseRoutes.map((route) => `/${route.path ?? ''}`);
    expect(
      SCREENS.map((screen) => screenPath(screen.slug)).filter(
        (path) => !listed.includes(path) || !routed.includes(path),
      ),
    ).toEqual([]);
  });

  /*
   * Each screen as every person it lists: the route's real guards let
   * them through (a person the gates refuse would land somewhere else),
   * and the page renders over the lived-in shop without an error.
   */
  describe.each(SCREENS.map((screen) => [screen.slug, screen] as const))(
    '%s',
    (_slug, screen) => {
      it.each(screen.personas.map((persona) => [persona]))(
        'opens for %s',
        async (persona) => {
          const { landed, harness } = await boot(
            screen.url,
            persona,
            screen.data[0] ?? DataState.LivedIn,
          );
          expect(landed.split('?')[0]).toBe(screen.url);
          expect(harness.routeDebugElement).not.toBeNull();
        },
        30_000,
      );

      it.each(screen.data.slice(1).map((data) => [data]))(
        'draws the %s shop',
        async (data) => {
          const persona = screen.personas[0];
          if (persona === undefined) throw new Error('a screen for nobody');
          const { landed, harness } = await boot(screen.url, persona, data);
          expect(landed.split('?')[0]).toBe(screen.url);
          expect(harness.routeDebugElement).not.toBeNull();
        },
        30_000,
      );
    },
  );
});

describe('the shop keeps what the app saves', () => {
  const book = SHOP_ACTS['petar-books-a-fade'];

  it('says why of every callable it does not perform', () => {
    expect(
      Object.entries(SHOP_SERVER)
        .filter(
          ([, entry]) =>
            typeof entry !== 'function' && entry.notKept.trim() === '',
        )
        .map(([callable]) => callable),
    ).toEqual([]);
  });

  it('books through the server, and the next read has the visit, its chair taken', async () => {
    const shop = await shopFor(Persona.Client, DataState.LivedIn);
    const ticks: number[] = [];
    shop.changes.subscribe((tick) => ticks.push(tick));
    if (book.callable !== Callables.CommitBooking) throw new Error('a book');

    const answer = await shop.call(book.callable, book.input);

    expect(answer.ok).toBe(true);
    const visit = shop.tables.visits.find(
      (entry) => entry.id === 'journey-petar-books-a-fade',
    );
    expect(visit?.localDate).toBe('2026-09-29');
    expect(visit?.contactName).toBe('Petar Ivanov');
    expect(visit?.startMinutes).toBe(at(15));
    expect(visit !== undefined && BookingLifecycle.isLive(visit)).toBe(true);
    const busy = shop.tables.busyDays.find(
      (day) =>
        day.barberId === ANALYTICS_FIXTURE_BARBERS.ivan &&
        day.localDate === visit?.localDate,
    );
    expect(busy?.blocks.some((block) => block.startMinutes === at(15))).toBe(
      true,
    );
    expect(ticks).toEqual([0, 1]);
    shop.close();
  });

  it('refuses the same chair twice and writes nothing', async () => {
    const shop = await shopFor(Persona.Client, DataState.LivedIn, [book]);
    if (book.callable !== Callables.CommitBooking) throw new Error('a book');
    const before = new Map(shop.store);

    const answer = await shop.call(book.callable, {
      ...book.input,
      attemptId: 'journey-petar-books-again' as typeof book.input.attemptId,
    });

    expect(answer.ok).toBe(false);
    expect(new Map(shop.store)).toEqual(before);
    shop.close();
  });

  it('frees the chair when the client cancels', async () => {
    const shop = await shopFor(
      Persona.Barber,
      DataState.LivedIn,
      actsNamed(['petar-books-a-fade', 'petar-cancels-the-fade']),
    );
    const visit = shop.tables.visits.find(
      (entry) => entry.id === 'journey-petar-books-a-fade',
    );
    expect(visit !== undefined && BookingLifecycle.isLive(visit)).toBe(false);
    const tuesday = shop.tables.busyDays.find(
      (day) =>
        day.barberId === ANALYTICS_FIXTURE_BARBERS.ivan &&
        day.localDate === visit?.localDate,
    );
    expect(
      tuesday?.blocks.some((block) => block.startMinutes === at(15)) ?? false,
    ).toBe(false);
  });

  it('replays an act sent through JSON as the act itself', async () => {
    const acts = actsNamed(['petar-books-a-fade', 'petar-cancels-the-fade']);
    const direct = await shopFor(Persona.Barber, DataState.LivedIn, acts);
    const parsed = await shopFor(
      Persona.Barber,
      DataState.LivedIn,
      JSON.parse(JSON.stringify(acts)) as ShopAct[],
    );
    expect(parsed.refused).toEqual([]);
    expect([...parsed.store]).toEqual([...direct.store]);
  });

  it('hides a previous reminder once that appointment has been cancelled', async () => {
    const client = await shopFor(Persona.Client, DataState.LivedIn, [book]);
    const uid = callerOf(Persona.Client).userId;
    const cancel = SHOP_ACTS['petar-cancels-the-fade'];
    if (!uid || cancel.callable !== Callables.CancelAppointment)
      throw new Error('Missing client fixture');
    const id = cancel.input.appointmentId;
    const visit = client.tables.visits.find((v) => v.id === id);
    if (!visit) throw new Error('Missing appointment');
    const reminder = NotificationId.of('spec-existing-reminder');
    client.keep(`${inboxPath(uid)}/${reminder}`, {
      ...NotificationPayload.appointmentReminder(
        id,
        visit.localDate,
        visit.startMinutes,
      ),
      readAtUtcMs: null,
      sentAtUtcMs: SHOWCASE_CLOCK.nowUtcMs,
    });
    const read = () => firstValueFrom(client.inbox.observeInbox(uid));
    expect(await read()).toMatchObject({
      ok: true,
      value: expect.arrayContaining([
        expect.objectContaining({ id: reminder }),
      ]),
    });
    expect((await client.call(cancel.callable, cancel.input)).ok).toBe(true);
    const after = await read();
    expect(
      after.ok &&
        after.value.every(
          (message) =>
            !('appointmentId' in message) || message.appointmentId !== id,
        ),
    ).toBe(true);
    client.close();
  });

  describe('shared phones in one tab', () => {
    const data = DataState.LivedIn;
    const frames: FrameShop[] = [];
    const open = async (persona: Persona) => {
      const frame = await openFrameShop(
        { ...FrameSettings.DEFAULT, data, persona },
        tabSaves(sessionStorage, data, {
          nextId: sequentialIds(`spec-phone-${frames.length}`),
        }),
      );
      frames.push(frame);
      return frame;
    };
    beforeEach(() => ShopJournal.clear(sessionStorage));
    afterEach(() => {
      for (const frame of frames.splice(0)) frame.close();
      ShopJournal.clear(sessionStorage);
    });

    const phone = async (persona: Persona) => {
      const settings = { ...FrameSettings.DEFAULT, data, persona };
      const providers = framePorts(settings, await open(persona));
      const injector = Injector.create({ providers });
      return {
        team: injector.get(TEAM_ADMIN_PORTS),
        access: injector.get(STAFF_PERMISSIONS_PORTS),
        analytics: injector.get(ANALYTICS_CALL_PORTS),
      };
    };

    it('replays the owner’s companion choice for clients without sharing the settings', async () => {
      const client = await open(Persona.Client);
      const owner = await open(Persona.Owner);
      const holder = loyaltyOf(client.base);
      if (!holder) throw new Error('Missing showcase loyalty holder');
      const current = (frame: FrameShop) =>
        frame.call(Callables.ManageCompanion, {
          companionAction: CompanionAction.Current,
          customerId: holder.customerId,
        });
      const publish = {
        ...CompanionSystem.initial,
        companionAction: CompanionAction.Publish,
        companionMode: CompanionMode.Fixed,
        fixedStyle: CompanionStyle.Sleeping,
      } as const;
      expect(await current(client)).toEqual({
        ok: true,
        value: {
          companionAction: CompanionAction.Current,
          companionStyle: CompanionStyle.Dapper,
        },
      });
      expect((await client.call(Callables.ManageCompanion, publish)).ok).toBe(
        false,
      );
      expect(
        await owner.call(Callables.ManageCompanion, publish),
      ).toMatchObject({
        ok: true,
        value: { version: 1 },
      });
      for (const screen of [client, await open(Persona.Client)]) {
        expect(await current(screen)).toEqual({
          ok: true,
          value: {
            companionAction: CompanionAction.Current,
            companionStyle: CompanionStyle.Sleeping,
          },
        });
      }
      expect(ShopJournal.read(sessionStorage, data)).toHaveLength(1);
    });

    it('saves an unassigned role, assigns two staff and replays private access on their phones', async () => {
      const barberId = callerOf(Persona.Barber).userId;
      const deskId = callerOf(Persona.Receptionist).userId;
      if (!barberId || !deskId) throw new Error('Missing shop accounts');
      const { team, access } = await phone(Persona.Owner);
      const roster = await team.listTeam({});
      if (!roster.ok) throw new Error(roster.error.errorCode);
      const eligible = roster.value.members
        .filter((member) => StaffPolicySystem.editable(member.memberRoles))
        .map((member) => member.memberUserId);
      expect(eligible).toEqual(expect.arrayContaining([barberId, deskId]));

      const directory = access.observeStaffDirectory();
      const revisions: (StaffPolicy | null)[] = [];
      const subscription = directory.subscribe((result) => {
        if (result.ok) revisions.push(result.value);
      });
      const save = (staffPolicy: StaffPolicy) =>
        team.setStaffPermissions({ changes: [], staffPolicy });
      const role: StaffPolicy.Entry = {
        groupName: 'No stock edits',
        memberUserIds: [],
        grants: [
          {
            staffCapability: StaffCapability.Inventory,
            accessScope: AccessScope.None,
          },
        ],
      };
      const unassigned = { ...StaffPolicy.empty, policies: [role] };
      expect((await save(unassigned)).ok).toBe(true);
      const saved = revisions[1];
      if (!saved?.policyRevision) throw new Error('Role was not published');
      expect(saved.policies).toEqual([role]);

      const assigned = { ...role, memberUserIds: [barberId, deskId] };
      expect((await save({ ...saved, policies: [assigned] })).ok).toBe(true);
      expect((await save(unassigned)).ok).toBe(false);
      subscription.unsubscribe();
      expect(revisions).toMatchObject([
        null,
        { policies: [role] },
        { policies: [assigned] },
      ]);
      expect(
        await firstValueFrom(access.observeStaffPermissions(null)),
      ).toMatchObject({
        ok: true,
        value: { barberInventoryScope: null, receptionistInventoryScope: null },
      });

      const barber = await phone(Persona.Barber);
      expect(
        await firstValueFrom(barber.access.observeStaffDirectory()),
      ).toMatchObject({ ok: false });
      const scopes = barber.access.observeStaffPermissions;
      expect(await firstValueFrom(scopes(barberId))).toMatchObject({
        ok: true,
        value: { barberInventoryScope: AccessScope.None },
      });
      expect(await firstValueFrom(scopes(deskId))).toMatchObject({ ok: false });
      const desk = await phone(Persona.Receptionist);
      expect(
        await firstValueFrom(desk.access.observeStaffPermissions(deskId)),
      ).toMatchObject({
        ok: true,
        value: { receptionistInventoryScope: AccessScope.None },
      });
      expect(
        (
          await desk.team.setStaffPermissions({
            changes: [],
            staffPolicy: saved,
          })
        ).ok,
      ).toBe(false);
    });

    it('enforces a personal exception on reports and restores inherited access when removed', async () => {
      const barberId = callerOf(Persona.Barber).userId;
      if (!barberId) throw new Error('Missing barber account');
      const { team, access } = await phone(Persona.Owner);
      const report = async () => {
        const barber = await phone(Persona.Barber);
        return barber.analytics.requestReport({
          scopeBarberIds: [],
          scopeLocationIds: [],
          fromLocalDate: SHOWCASE_CLOCK.today,
          toLocalDate: null,
          analyticsSpan: AnalyticsSpan.Day,
          analyticsComparison: AnalyticsComparison.Previous,
        });
      };
      const personal: StaffPolicy.Entry = {
        groupName: null,
        memberUserIds: [barberId],
        grants: [
          {
            staffCapability: StaffCapability.Analytics,
            accessScope: AccessScope.None,
          },
        ],
      };
      const save = (staffPolicy: StaffPolicy) =>
        team.setStaffPermissions({ changes: [], staffPolicy });
      expect(
        (await save({ ...StaffPolicy.empty, policies: [personal] })).ok,
      ).toBe(true);
      expect(await report()).toMatchObject({
        ok: false,
        error: { serverErrorCode: AccessErrorCode.Denied },
      });
      const saved = await firstValueFrom(access.observeStaffDirectory());
      if (!saved.ok || !saved.value) throw new Error('Missing exception');
      expect((await save({ ...saved.value, policies: [] })).ok).toBe(true);
      expect((await report()).ok).toBe(true);
    });

    it('delivers real book, move and cancel notices to the other person, keeping read receipts across reloads', async () => {
      const clientId = callerOf(Persona.Client).userId;
      const barberId = callerOf(Persona.Barber).userId;
      const move = ClientOperationId.parse('spec-move-the-fade');
      const cancel = SHOP_ACTS['petar-cancels-the-fade'];
      if (
        !clientId ||
        !barberId ||
        !move.ok ||
        book.callable !== Callables.CommitBooking ||
        cancel.callable !== Callables.CancelAppointment
      ) {
        throw new Error('Missing booking fixtures');
      }
      const { appointmentId } = cancel.input;
      const messages = async (shop: FrameShop, uid: UserId) => {
        const read = await firstValueFrom(shop.inbox.observeInbox(uid));
        if (!read.ok) throw new Error('Cannot read own inbox');
        return read.value.filter(
          (message) =>
            'appointmentId' in message &&
            message.appointmentId === appointmentId,
        );
      };

      const client = await open(Persona.Client);
      expect((await client.call(book.callable, book.input)).ok).toBe(true);
      expect((await client.call(book.callable, book.input)).ok).toBe(true);
      expect(
        (await firstValueFrom(client.inbox.observeInbox(barberId))).ok,
      ).toBe(false);
      const barber = await open(Persona.Barber);
      const booked = await messages(barber, barberId);
      expect(booked).toMatchObject([
        {
          notificationTopic: NotificationTopic.ChairBooked,
          startMinutes: at(15),
          readAtUtcMs: null,
        },
      ]);
      expect(
        (
          await barber.inbox.markNotificationsRead(
            barberId,
            booked.map((n) => n.id),
            SHOWCASE_CLOCK.nowUtcMs,
          )
        ).ok,
      ).toBe(true);

      const moved = await client.call(Callables.RescheduleAppointment, {
        appointmentId,
        locationId: book.input.locationId,
        localDate: book.input.localDate,
        attemptId: move.value,
        contact: null,
        seats: book.input.seats.map((seat) => ({
          ...seat,
          startMinutes: at(17),
        })),
      });
      expect(moved).toMatchObject({ ok: true });
      expect(await messages(await open(Persona.Client), clientId)).toEqual([]);
      const reopened = await open(Persona.Barber);
      expect(await messages(reopened, barberId)).toMatchObject([
        {
          notificationTopic: NotificationTopic.ChairMoved,
          movedFromStartMinutes: at(15),
          startMinutes: at(17),
          readAtUtcMs: null,
        },
        {
          notificationTopic: NotificationTopic.ChairBooked,
          readAtUtcMs: SHOWCASE_CLOCK.nowUtcMs,
        },
      ]);
      const cancelled = await reopened.call(Callables.TransitionAppointment, {
        repeatSeriesId: null,
        expectedVersion: null,
        appointmentId,
        operationId: cancel.input.operationId,
        toBookingStatus: BookingStatus.Cancelled,
        cancellationReason: CancellationReason.StaffBarberAbsence,
        seatId: null,
      });
      expect(cancelled).toMatchObject({ ok: true });
      const final = await open(Persona.Client);
      expect(await messages(final, clientId)).toMatchObject([
        {
          notificationTopic: NotificationTopic.AppointmentCancelled,
          startMinutes: at(17),
        },
      ]);
      const owner = await open(Persona.Owner);
      expect(
        owner.tables.audit.some(
          (row) =>
            row.resourceId === AuditResourceId.forAppointment(appointmentId),
        ),
      ).toBe(true);
      expect(await messages(reopened, barberId)).toHaveLength(2);
      expect(final.refused).toEqual([]);
    });

    it('keeps team notes across staff frames, honours clears and never shares them with clients', async () => {
      const barber = await open(Persona.Barber);
      const colleague = await open(Persona.Owner);
      const visit = barber.tables.visits[0];
      if (!visit) throw new Error('Missing fixture appointment');
      const id = visit.id;
      const note = {
        id,
        text: 'Scissors only',
        authorUserId: callerOf(Persona.Barber).userId,
        writtenAtUtcMs: SHOWCASE_CLOCK.nowUtcMs,
      };
      const read = (frame: FrameShop) =>
        firstValueFrom(frame.notes.observeAppointmentNote(id));
      expect((await barber.notes.saveAppointmentNote(id, note)).ok).toBe(true);
      const appended = await colleague.notes.updateAppointmentNote(
        id,
        (stored) => ({
          ...note,
          authorUserId: callerOf(Persona.Owner).userId,
          text: `${stored?.text} · no product`,
        }),
      );
      expect(appended).toMatchObject({
        ok: true,
        value: { text: 'Scissors only · no product' },
      });
      const reopened = await open(Persona.Barber);
      expect(await read(reopened)).toEqual(appended);
      const client = await open(Persona.Client);
      expect((await read(client)).ok).toBe(false);
      expect((await client.notes.saveAppointmentNote(id, null)).ok).toBe(false);
      expect(client.tables.visits.find((row) => row.id === id)).toEqual(visit);
      expect((await reopened.notes.saveAppointmentNote(id, null)).ok).toBe(
        true,
      );
      expect(await read(await open(Persona.Owner))).toEqual({
        ok: true,
        value: null,
      });
      expect(ShopJournal.read(sessionStorage, data)).toHaveLength(3);
      await reopened.notes.saveAppointmentNote(id, note);
      ShopJournal.clear(sessionStorage);
      expect(await read(await open(Persona.Barber))).toEqual({
        ok: true,
        value: null,
      });
    });
  });

  it('reads the profile a save changed', async () => {
    const shop = await shopFor(Persona.Client, DataState.LivedIn);
    const answer = await shop.call(Callables.UpdateProfile, {
      firstName: 'Pétar',
      lastName: null,
      birthDate: null,
    });
    expect(answer.ok).toBe(true);
    expect(
      shop.tables.users.find((user) => user.id === 'u-petar')?.firstName,
    ).toBe('Pétar');
    expect(await firstValueFrom(shop.changes)).toBe(1);
  });
});

describe('the app’s journeys', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('names screens and acts that exist, each journey once', () => {
    const slugs = JOURNEYS.map((journey) => journey.slug);
    expect(slugs.filter((slug, at) => slugs.indexOf(slug) !== at)).toEqual([]);
    expect(
      JOURNEYS.flatMap((journey) =>
        journey.steps
          .filter(
            (step) =>
              screenOf(step.screen) === null ||
              step.acts.some((name) => !(name in SHOP_ACTS)),
          )
          .map(() => journey.slug),
      ),
    ).toEqual([]);
  });

  it('distinguishes an isolated first step from a gallery phone across the frame URL', () => {
    const roundTrip = (settings: FrameSettings) =>
      FrameSettings.fromQuery(
        new URL(
          FrameSettings.frameUrl('/book', settings),
          'https://showcase.test',
        ).searchParams,
      );
    expect(roundTrip(FrameSettings.DEFAULT).acts).toBeNull();
    expect(roundTrip({ ...FrameSettings.DEFAULT, acts: [] }).acts).toEqual([]);
    const acts = ['petar-joins-waitlist', 'petar-leaves-waitlist'];
    expect(roundTrip({ ...FrameSettings.DEFAULT, acts }).acts).toEqual(acts);
  });

  it('keeps the waitlist journey phones independent with the same booked visits', async () => {
    const journey = JOURNEYS.find((entry) => entry.slug === 'waitlist');
    if (!journey) throw new Error('Missing waitlist journey');
    const phones = await Promise.all(
      journey.steps.map((step, index) =>
        shopFor(
          step.persona,
          DataState.LivedIn,
          actsNamed(actsUpTo(journey, index)),
        ),
      ),
    );
    const active = () =>
      phones.map(
        (shop) =>
          shop.tables.waitlist.filter(
            (request) => request.waitlistStatus === WaitlistStatus.Open,
          ).length,
      );
    expect(active()).toEqual([0, 1, 0, 1, 1]);
    const joined = phones[1];
    const request = joined?.tables.waitlist[0];
    if (!joined || !request)
      throw new Error('The active phone needs a request');
    const left = await joined.call(Callables.CancelWaitlist, {
      requestId: request.id,
    });
    expect(left.ok).toBe(true);
    expect(active()).toEqual([0, 0, 0, 1, 1]);
    for (const phone of phones) {
      expect(phone.tables.visits).toEqual(phones[0]?.tables.visits);
      phone.close();
    }
  });

  it('offers the cancelled chair and expires it in only the phone whose clock advances', async () => {
    const journey = JOURNEYS.find((entry) => entry.slug === 'waitlist-offer');
    if (!journey) throw new Error('Missing waitlist offer journey');
    const phones = await Promise.all(
      journey.steps.map((step, index) =>
        shopFor(
          step.persona,
          DataState.LivedIn,
          actsNamed(actsUpTo(journey, index)),
        ),
      ),
    );
    try {
      const [, barber, client, other] = phones;
      const ivan = callerOf(Persona.Barber).userId;
      const petar = callerOf(Persona.Client).userId;
      if (!barber || !client || !other || !ivan || !petar)
        throw new Error('Missing waitlist actors');
      expect(inboxOf(barber.store, ivan)).toContainEqual(
        expect.objectContaining({
          notificationTopic: NotificationTopic.WaitlistJoined,
        }),
      );
      expect(inboxOf(client.store, petar)).toContainEqual(
        expect.objectContaining({
          notificationTopic: NotificationTopic.WaitlistMatch,
        }),
      );
      const offer = client.tables.waitlist[0];
      if (!offer?.offerExpiresAtUtcMs) throw new Error('Missing lease');
      expect(offer.localDates).toHaveLength(2);
      expect(offer.offerSeats[0]?.startMinutes).toBe(at(15));
      expect(offer.waitlistStatus).toBe(WaitlistStatus.Matched);
      await expireOffers(
        client.store,
        client.base.policy,
        offer.offerExpiresAtUtcMs,
      );
      const refreshed = tablesOf(client.store);
      expect(refreshed.waitlist[0]).toMatchObject({
        waitlistStatus: WaitlistStatus.Open,
        offerExpiresAtUtcMs: null,
        offerSeats: [],
      });
      expect(refreshed.busyDays.flatMap((day) => day.holds)).toEqual([]);
      expect(other.tables.waitlist[0]).toEqual(offer);
      expect(other.tables.busyDays.flatMap((day) => day.holds)).toHaveLength(1);
    } finally {
      for (const phone of phones) phone.close();
    }
  });

  it('lists every journey in the catalogue, each with its showcase route', () => {
    const listed = (
      CATALOG.find((group) => group.id === 'screens')?.entries ?? []
    ).map((entry) => entry.path);
    const routed = showcaseRoutes.map((route) => `/${route.path ?? ''}`);
    expect(
      JOURNEYS.map((journey) => journeyPath(journey.slug)).filter(
        (path) => !listed.includes(path) || !routed.includes(path),
      ),
    ).toEqual([]);
  });

  describe.each(JOURNEYS.map((journey) => [journey.slug, journey] as const))(
    '%s',
    (_slug, journey) => {
      it('lands every act on the shop the steps before it left', async () => {
        const shop = await shopFor(
          Persona.Visitor,
          DataState.LivedIn,
          actsNamed(actsUpTo(journey, journey.steps.length - 1)),
        );
        expect(
          shop.refused.map(({ act, error }) => ({
            act: act.operationId,
            error: error.serverErrorCode ?? error.errorCode,
          })),
        ).toEqual([]);
      });

      it.each(
        journey.steps.map((step, index) => [index + 1, step, index] as const),
      )(
        'opens step %i for its person',
        async (_n, step, index) => {
          const screen = screenOf(step.screen);
          if (screen === null) throw new Error(`no screen ${step.screen}`);
          const url = step.url ?? screen.url;
          const { landed, harness } = await boot(
            url,
            step.persona,
            DataState.LivedIn,
            actsNamed(actsUpTo(journey, index)),
          );
          expect(landed.split('?')[0]).toBe(url.split('?')[0]);
          expect(harness.routeDebugElement).not.toBeNull();
        },
        30_000,
      );
    },
  );
});
