import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EnvironmentProviders, Injectable, type Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UiMap } from '@creativo/ui/content';
import { UiCodeScanner } from '@creativo/ui/inputs';
import { SHEET_STAGED } from '@creativo/ui/layout-and-organization';
import {
  Translation,
  TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { Observable, firstValueFrom, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BirthDate,
  E164,
  ShopNow,
} from '@creativo/domains/foundation/components';
import {
  BookingLifecycle,
  CancelledSide,
  DiscountSource,
  EditCommand,
  Seat,
  SeatOccupant,
  SeatOutcome,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import {
  CouponOccasion,
  DiscountMethod,
  VoucherCode,
} from '@creativo/domains/loyalty/components';
import {
  CustomerOrigin,
  type VisitLeg,
  CustomerPhotoConsent,
} from '@creativo/domains/customers/components';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  FlagName,
  WriteProvenance,
} from '@creativo/domains/contracts/components';
import { PhotoOrigin } from '@creativo/domains/catalog/components';
import { Role } from '@creativo/domains/identity/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  AppointmentPhoto,
  Customer,
} from '@creativo/domains/customers/entities';
import type { JournalEntry } from '@creativo/domains/loyalty/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  AppointmentId,
  AppointmentPhotoId,
  BarberId,
  CouponGrantId,
  Currency,
  CustomerId,
  DurationMinutes,
  EndMinute,
  GiftVoucherId,
  LocalDate,
  LocationId,
  MinuteOfDay,
  PriceCents,
  SeasonId,
  SeatId,
  ServiceId,
  ServiceVariantId,
  UserId as CoreUserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { VoucherRefusal } from '@creativo/domains/loyalty/primitives';
import { VisitDraftSystem } from '@creativo/domains/scheduling/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_TIME_ZONE,
  customerOf,
  draftPersonKey,
  localDate,
  memoryAvatarPorts,
  memoryClockPorts,
  memoryFlagsPorts,
  minute,
  trackMinute,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  type LoyaltyClientFixture,
  loyaltyAccountFixtures,
  memoryClientJournalPorts,
  memoryCouponVoucherPorts,
  memoryLoyaltyAccountReadPorts,
  memoryLoyaltyCatalogReadPorts,
  memoryLoyaltyWorld,
} from '@creativo/domains/loyalty/testing';
import {
  appointmentFixture,
  locationFixture,
  seatFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import { memoryAppointmentPhotoPorts } from '@creativo/domains/customers/testing';
import { memoryAppointmentReadPorts } from '@creativo/domains/scheduling/testing';
import {
  memoryCustomerPorts,
  memoryProfilePorts,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import { memoryProgramsWorld } from '@creativo/domains/marketing/testing';
import {
  APPOINTMENT_PHOTO_PORTS,
  APPOINTMENT_READ_PORTS,
  AVATAR_PORTS,
  CLIENT_JOURNAL_PORTS,
  CLOCK_PORTS,
  COUPON_VOUCHER_PORTS,
  CUSTOMER_PORTS,
  DEFAULT_LOCATION_PORTS,
  FLAGS_PORTS,
  LOCATION_LOAD_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
  PROFILE_PORTS,
} from '@creativo/infrastructure/ports';
import {
  AchievementCategoryPage,
  AchievementDetailPage,
  AchievementScope,
  ClientAchievementsPage,
  ClientCard,
  ClientCardStore,
  ClientLedgerPage,
  ClientLoyaltyPage,
  ClientRecordsPage,
} from '@creativo/features/customer-record';
import { StaffTimeGrid } from '../time-grid/staff-time-grid';
import { ArrivalVerb } from '../row-verb';
import {
  type VisitEditorFrameDay,
  type VisitEditorGalleryPick,
  type VisitEditorPhoto,
  StaffVisitEditor,
  type VisitEditorServiceOption,
  type VisitEditorShopOption,
  type VisitEditorClientSection,
  type VisitEditorCommit,
  type VisitEditorVm,
  nameSaysRule,
  parsePriceInput,
} from './staff-visit-editor';

/**
 * The editor's own behaviour — the ladder, the one-level page stack, the
 * derived end time and the note reveal.
 *
 * Every one of these is a property of THIS component rather than of the day
 * it was opened from, so they are exercised against a literal VM: a failure
 * here is a bug in the sheet, never a bug in a store that fed it.
 */

/**
 * Only the strings the assertions read back.
 *
 * Flat keys, deliberately: the assertions below are about the SHAPE the
 * copy takes — `45 мин · до 10:45` is a duration and the end it yields on
 * one line — and a test that asserts against `staff.visit.durationOption`
 * would pass while the interpolation was broken.
 */
@Injectable()
class TestTranslationLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({
      'staff.visit.title': 'Час',
      'staff.visit.day': 'Ден',
      'staff.visit.start': 'Начало',
      'staff.visit.duration': 'Времетраене',
      'staff.visit.durationOption': '{{minutes}} мин · до {{end}}',
      'staff.visit.minutes': '{{minutes}} мин',
      'staff.visit.services': 'Услуги',
      'staff.visit.barbers': 'Бръснари',
      'staff.visit.barber': 'Бръснар',
      'staff.visit.service': 'Услуга',
      'staff.visit.addService': 'Добави услуга',
      'staff.visit.serviceMore': 'Още една',
      'staff.visit.serviceLess': 'Махни една',
      'staff.visit.servicesAddOne': 'Добави',
      'staff.visit.servicesApply': 'Приложи',
      'staff.visit.servicesAddCount': 'Добави {{count}} услуги',
      'staff.visit.addOnsFor': 'Добавки към „{{service}}“',
      'staff.visit.removeServiceNamed': 'Премахни услугата: {{name}}',
      'staff.visit.addClient': 'Добави клиент',
      'staff.visit.addNote': 'Добави бележка',
      'staff.visit.teamNote': 'Бележка за екипа',
      'staff.visit.notePlaceholder':
        'Напр. предпочитания, алергии, напомняния…',
      'staff.visit.money': 'Пари',
      'staff.visit.tip': 'Бакшиш',
      'staff.visit.shop': 'Салон',
      'staff.visit.shopUnknown': '—',
      'staff.visit.shopView': 'Изглед',
      'staff.visit.shopMap': 'Карта',
      'staff.visit.shopList': 'Списък',
      'staff.visit.chooseService': 'Избери услуга',
      'staff.visit.newTitle': 'Нов час',
      'staff.visit.byCatalogue': 'По каталог',
      'staff.day.visitNoPhone': 'Няма номер',
      'staff.visit.tipNone': 'Без',
      'staff.visit.tipRoundUp': 'общо {{total}}',
      'staff.visit.tipPageAmount': 'Друга сума',
      'staff.visit.tipStepDown': 'Намали',
      'staff.visit.tipStepUp': 'Увеличи',
      'staff.visit.tipPageDescription': 'Оставен от клиента',
      'staff.visit.frameExpand': 'На цял екран',
      'staff.visit.frameCollapse': 'Изход от цял екран',
      'staff.visit.tipInDock': '+{{amount}} бакшиш',
      'staff.visit.discount': 'Отстъпка',
      'staff.visit.conflict': 'Застъпва се с {{name}} · {{start}} – {{end}}',
      'staff.visit.outsideRoster': 'Извън смяната — отваря {{time}}',
      'staff.visit.discountNone': 'Няма',
      'staff.visit.photos': 'Снимки',
      'staff.visit.addPhoto': 'Добави снимка',
      'staff.visit.photoTake': 'Снимай',
      'staff.visit.photoUpload': 'От устройството',
      'staff.visit.photoMenu': 'Добавяне на снимка',
      'staff.visit.photoSystem': 'От галерията',
      'staff.visit.photoSystemHint': 'Снимки от каталога и работата на салона.',
      'staff.visit.photoSystemEmpty': 'Още няма снимки в галерията.',
      'staff.visit.cameraStarting': 'Камерата се включва…',
      'staff.visit.cameraReady': 'Насочи и снимай.',
      'staff.visit.cameraDenied': 'Няма достъп до камерата.',
      'staff.visit.cameraUnsupported':
        'Тук няма камера — качи снимка от телефона.',
      'staff.visit.photoShutter': 'Снимай',
      'staff.visit.photosSelected': 'Избрани',
      'staff.visit.photosAdd': 'Добави',
      'staff.visit.photo': 'Снимка',
      'staff.visit.photoTakenAt': 'Снимано',
      'staff.visit.photoChair': 'Бръснар',
      'staff.visit.photoClient': 'Клиент',
      'staff.visit.leftOffNamed':
        'Вече не е в каталога: {{services}}. Избери друга услуга.',
      'staff.visit.leftOffUnnamed':
        'Услуга от това посещение вече не е в каталога. Избери друга.',
      'staff.visit.photoRemove': 'Изтрий снимката',
      'staff.visit.galleryGroup': 'Галерия на услугата',
      'staff.visit.galleryAdd': 'Добави в галерията на услугата',
      'staff.visit.galleryMenu': 'В галерията на коя услуга',
      'staff.visit.galleryShowsNow':
        'Клиентът е съгласен — снимката ще се покаже веднага.',
      'staff.visit.galleryWaits':
        'Клиентът още не е дал съгласие — снимката ще чака, видима само за екипа.',
      'staff.visit.photoOpen': 'Снимка от {{when}}',
      'staff.visit.appliedRow': 'Приложени',
      'staff.visit.discountCount': '{{count}} отстъпки',
      'staff.visit.discountApplied': '{{count}} приложени',
      'staff.visit.addDiscount': 'Добави отстъпка',
      'staff.visit.discountHasGrant': 'Има купон: {{label}}',
      'staff.visit.couponBlocked': 'Не се комбинира',
      'staff.visit.applyDiscount': 'Приложи {{what}}',
      'staff.visit.applyGrant': 'Приложи купона',
      'staff.visit.kindGrant': 'Купон на клиента',
      'staff.visit.discountKind': 'Вид',
      'staff.visit.kindCoupon': 'Ваучер / Купон',
      'staff.visit.kindCouponDetail':
        'Код от ваучер или купон — въведен или сканиран',
      'staff.visit.kindPromoDetail': 'Кодовете на салона',
      'staff.visit.scan': 'Сканирай',
      'staff.visit.scanTitle': 'Сканирай код',
      'staff.visit.scanHint': 'Насочи камерата към QR кода или баркода',
      'staff.visit.scanStarting': 'Пускам камерата…',
      'staff.visit.scanScanning': 'Търся код…',
      'staff.visit.scanDenied': 'Няма достъп до камерата. Въведи кода на ръка.',
      'staff.visit.scanUnsupported':
        'Това устройство не сканира. Въведи кода на ръка.',
      'staff.visit.scanTypeInstead': 'Въведи на ръка',
      'staff.visit.remove': 'Премахни',
      'staff.visit.removeNamed': 'Премахни: {{name}}',
      'staff.visit.showOnMap': 'Покажи {{location}} на картата',
      'staff.visit.kindPromo': 'Промо код',
      'staff.visit.useNow': 'Използвай',
      'staff.visit.voucherCodePlaceholder': 'напр. GIFT2025',
      'staff.visit.stacks': 'комбинира се',
      'staff.visit.alone': 'само този',
      'staff.visit.discountScope': 'Отстъпка за целия час',
      'staff.visit.discountAmount': 'Сума',
      'staff.visit.discountPercent': 'Процент',
      'staff.visit.discountUnknownCode': 'Няма такъв код.',
      'staff.visit.discountChecking': 'Проверявам…',
      'staff.visit.discountFree': 'Безплатна услуга',
      'staff.visit.removeDiscountNamed': 'Премахни отстъпката: {{name}}',
      'staff.visit.voucher': 'Ваучер',
      'staff.visit.voucherLeft': 'остават {{amount}}',
      'staff.visit.removeVoucherNamed': 'Премахни ваучера: {{name}}',
      'staff.visit.voucherEmpty': 'Ваучерът е изчерпан.',
      'staff.visit.voucherExpired': 'Ваучерът е изтекъл.',
      'staff.visit.voucherVoid': 'Ваучерът е анулиран.',
      'staff.visit.voucherNothingLeft': 'Няма какво да покрие.',
      'staff.visit.codeAlready': 'Вече е добавен.',
      'staff.visit.atShop': 'В салона',
      'staff.visit.addPromo': 'Добави промоция',
      'staff.visit.addTip': 'Добави бакшиш',
      'staff.visit.forWhom': 'За кого',
      'staff.visit.variant': 'Вариант',
      'staff.visit.catalogMinutes': 'Каталог: {{minutes}} мин',
      'staff.visit.catalogPrice': 'Каталог: {{price}}',
      'staff.visit.seated': 'Добавена',
      'staff.visit.confirm': 'Потвърди',
      'staff.visit.peopleCount': 'Клиенти: {{count}}',
      'staff.visit.walkIn': 'Случаен клиент',
      'staff.visit.walkInNumbered': 'Случаен клиент {{number}}',
      'staff.visit.newClient': 'Нов клиент',
      'staff.visit.exactMatch': 'Вече е клиент',
      'staff.client.noAccount': 'Без профил',
      'staff.visit.newClientParts': 'Нов клиент: {{parts}}',
      'staff.visit.clientsRecent': 'Скорошни',
      'staff.visit.searchHint':
        'Търси по име или телефон — или създай нов клиент.',
      'staff.visit.onVisit': 'На посещението',
      'staff.visit.newClientTitle': 'Нов клиент',
      'staff.visit.clientName': 'Име',
      'staff.visit.clientPhone': 'Телефон',
      'staff.visit.clientEmail': 'Имейл',
      'staff.visit.addPerson': 'Добави клиента',
      'staff.visit.end': 'Край',
      'staff.visit.timingMode': 'Времетраене или край',
      'staff.visit.servicesFor': 'За {{name}}',
      'staff.visit.removeClient': 'Махни',
      'staff.visit.removeClientNamed': 'Махни: {{name}}',
      'staff.pickerName': '{{label}}: {{value}}',
      'staff.listMore': '{{list}}, {{item}}',
      'staff.visit.cancelFor': 'Откажи за {{names}}',
      'staff.visit.clientNoteFrom': 'От клиента',
      'staff.visit.notSavedYet': 'Още не се записва.',
      'staff.visit.custom': 'по договорка',
      'staff.visit.rebook': 'Запиши пак',
      'staff.visit.confirmRequest': 'Потвърди заявката',
      'staff.visit.requestLine': 'Клиентът чака отговор',
      'staff.visit.exits': 'Отказ или неявяване',
      'staff.visit.cancelVisit': 'Откажи часа',
      'staff.visit.cancelAndBlock': 'Откажи и блокирай времето',
      'staff.day.statusArrived': 'Дошъл',
      'staff.visit.back': 'Назад',
      'staff.day.cancelDismiss': 'Затвори',
      'staff.day.moreActions': 'Още действия',
      'staff.day.visitCall': 'Обади се',
    });
  }
}

/** The sheet's draft, as a spec reads who sits where. */
function draftOfSheet(sheet: StaffVisitEditor): {
  readonly clients: readonly { readonly id: string }[];
  readonly legs: readonly { readonly clientId: string }[];
} {
  return (
    sheet as unknown as { draft: () => ReturnType<typeof draftOfSheet> }
  ).draft();
}

function provideTestI18n(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg', 'en'],
      defaultLang: 'bg',
      fallbackLang: 'bg',
      missingHandler: { logMissingKey: false },
    },
    loader: TestTranslationLoader,
  });
}

/** A tip literal in cents. */
const cents = (raw: number): PriceCents => unwrapOk(PriceCents.of(raw));

/** A service's length literal. */
const mins = (raw: number): DurationMinutes =>
  unwrapOk(DurationMinutes.of(raw));

/**
 * The shop's "now" on a day at a minute — the VM's `now` (pass D, D-10.5:
 * it replaced the `todayKey` + `nowMinute` pair). Its instant is pinned and
 * never read by the sheet's wall-clock rules.
 */
const nowOn = (day: string, at: number): ShopNow =>
  ShopNow.of(localDate(day), minute(at), utcMs('2026-08-26T10:00:00+03:00'));

/** One 10:00–10:45 visit in Иван's chair: a 30-minute cut and a 15-minute beard. */
function visit(partial: Partial<VisitEditorVm> = {}): VisitEditorVm {
  return {
    appointmentId: AppointmentId.of('appointment-1'),
    rowId: 'appointment-1#ivan',
    // The Center's — the seed's first shop; the shop test hands the sheet two.
    locationId: LocationId.of('loc-center'),
    // …and its zone, every instant on the sheet is read in.
    timeZone: FIXTURE_TIME_ZONE,
    // An ordinary one-person visit: nobody else is in this booking, so the
    // peer run does not render. The party case has its own test.
    peers: [],
    // Regime A — the status verbs write today, through a callable that
    // ships. They are not part of the draft.
    primaryVerb: {
      rowVerb: ArrivalVerb.Arrived,
      label: 'Дойде',
      destructive: false,
    },
    overflowVerbs: [],
    acting: false,
    dayKey: localDate('2026-08-26'),
    // The shop's "now" is the EVE of the visit (a reader's clock that says
    // nothing on the visit's own day — what the old fixture's `todayKey` on
    // the day with no `nowMinute` said): nothing on it has started, no
    // neighbour has ended, and the year is the visit's. A case that needs
    // the clock on the day hands its own (`nowOn`).
    now: nowOn('2026-08-25', 600),
    /*
     * ⚠ EXACTLY what `dayLabelFor` produces for `dayKey`, and it was not.
     *
     * The VM's label comes from the parent's formatter and the draft's from
     * the editor's own — the twinning already flagged on both functions — so
     * a fixture whose label disagrees with its key makes the sheet dirty the
     * moment a day is stepped away and back. It also said `вт` for a date
     * that is a Wednesday, which no formatter would ever have written.
     */
    dayLabel: 'ср, 26.08',
    startMinute: trackMinute(600),
    endMinute: trackMinute(645),
    legs: [
      {
        seatId: SeatId.of('seat-cut'),
        serviceId: ServiceId.of('cut'),
        variantId: null,
        serviceLabel: 'Класическо подстригване',
        durationMinutes: mins(30),
        priceCents: cents(2000),
        currency: Currency.EUR,
        priceLabel: '20,00 €',
        barberId: BarberId.of('ivan'),
        barberName: 'Иван',
        barberTone: 0,
        overridden: false,
      },
      {
        seatId: SeatId.of('seat-beard'),
        serviceId: ServiceId.of('beard'),
        variantId: null,
        serviceLabel: 'Оформяне на брада',
        durationMinutes: mins(15),
        priceCents: cents(800),
        currency: Currency.EUR,
        priceLabel: '8,00 €',
        barberId: BarberId.of('niko'),
        barberName: 'Нико',
        barberTone: 1,
        overridden: false,
      },
    ],
    clientLabel: 'Мартин Илиев',
    clientUserId: CoreUserId.of('user-martin'),
    clientCustomerId: null,
    phone: '+359 88 123 4567',
    phoneHref: '+359881234567',
    clientMeta: 'Нов',
    note: 'Закъснявам 5 минути.',
    teamNote: null,
    attachmentsClosed: false,
    priceLabel: '28,00 €',
    priceCents: cents(2800),
    currency: Currency.EUR,
    // Nothing recorded — NOT zero, which is why the sheet offers an add-row
    // rather than a field reading `0,00 €`.
    tipLabel: null,
    tipCents: null,
    // Full price, nothing paid ahead — the bill's ladder holds only the seats.
    discounts: [],
    vouchers: [],
    // Live — nothing has settled it, so the head has nothing to say.
    resolution: null,
    bookingStatus: BookingStatus.Confirmed,
    statusLabel: 'Потвърден',
    arrivedMinute: null,
    chairId: BarberId.of('ivan'),
    chairName: 'Иван',
    chairTone: 0,
    neighbours: [
      {
        name: 'Мартин',
        startMinute: trackMinute(540),
        endMinute: trackMinute(590),
        tone: 2,
      },
    ],
    rosterStartMinute: trackMinute(540),
    rosterEndMinute: trackMinute(1080),
    ...partial,
  };
}

/*
 * More than one row, deliberately: with a single service the quick-add menu
 * and the search page below it were indistinguishable from each other, and
 * "the query does not shorten the menu" could not tell a filtered list from
 * an unfiltered one.
 */
const CATALOGUE: readonly VisitEditorServiceOption[] = [
  {
    id: 'cut:short',
    serviceId: ServiceId.of('cut'),
    variantId: ServiceVariantId.of('short'),
    variantLabel: 'Къса коса',
    label: 'Подстригване · Къса коса',
    serviceLabel: 'Подстригване',
    minutes: mins(30),
    priceLabel: '20,00 €',
    priceCents: cents(2000),
    currency: Currency.EUR,
  },
  {
    id: 'cut:long',
    serviceId: ServiceId.of('cut'),
    variantId: ServiceVariantId.of('long'),
    variantLabel: 'Дълга коса',
    label: 'Подстригване · Дълга коса',
    serviceLabel: 'Подстригване',
    minutes: mins(45),
    priceLabel: '24,00 €',
    priceCents: cents(2400),
    currency: Currency.EUR,
  },
  {
    id: 'wash',
    serviceId: ServiceId.of('wash'),
    variantId: null,
    label: 'Измиване',
    minutes: mins(10),
    priceLabel: '5,00 €',
    priceCents: cents(500),
    currency: Currency.EUR,
  },
  {
    id: 'fade',
    serviceId: ServiceId.of('fade'),
    variantId: null,
    label: 'Фейд',
    minutes: mins(45),
    priceLabel: '28,00 €',
    priceCents: cents(2800),
    currency: Currency.EUR,
  },
  {
    id: 'beard',
    serviceId: ServiceId.of('beard'),
    variantId: null,
    label: 'Оформяне на брада',
    minutes: mins(15),
    priceLabel: '8,00 €',
    priceCents: cents(800),
    currency: Currency.EUR,
  },
];

describe('parsePriceInput', () => {
  it('reads what a keypad and a formatted label both produce', () => {
    expect(parsePriceInput('18')).toBe(1800);
    expect(parsePriceInput('18,5')).toBe(1850);
    expect(parsePriceInput('18.50')).toBe(1850);
    expect(parsePriceInput('1.234,50')).toBe(123450);
    expect(parsePriceInput(' 28,00 € ')).toBe(2800);
    expect(parsePriceInput('0')).toBe(0);
  });

  it('refuses what is not money', () => {
    expect(parsePriceInput('')).toBeNull();
    expect(parsePriceInput('free')).toBeNull();
    expect(parsePriceInput('1,234')).toBeNull();
    expect(parsePriceInput('€')).toBeNull();
  });
});

/**
 * The app's clock as the sheet reads it — pinned, never the wall clock: it
 * only stamps a minted seat or guest id and a captured photo's name. The
 * fixture day's 10:00 in the shop's zone.
 */
const EDITOR_NOW_MS = utcMs('2026-08-26T10:00:00+03:00');

describe('StaffVisitEditor', () => {
  let fixture: ComponentFixture<StaffVisitEditor>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StaffVisitEditor],
      providers: [
        // Every row at once; the staging has its own case.
        { provide: SHEET_STAGED, useValue: false },
        ...provideTestI18n(),
        { provide: CLOCK_PORTS, useValue: memoryClockPorts(EDITOR_NOW_MS) },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(StaffVisitEditor);
    fixture.componentRef.setInput('uiMayEdit', true);
    fixture.componentRef.setInput('uiMayEditWhole', true);
    fixture.componentRef.setInput('uiMayCancel', true);
    fixture.componentRef.setInput('uiMayCancelWhole', true);
  });

  function render(vm: VisitEditorVm = visit()): HTMLElement {
    fixture.componentRef.setInput('vm', vm);
    fixture.componentRef.setInput('uiServices', CATALOGUE);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const find = (host: HTMLElement, testId: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

  /**
   * A control's accessible name: its `ui-label`'s title. A glyph-alone button
   * carries no `aria-label`; the title, visually hidden, names it.
   */
  const nameOf = (el: Element | null | undefined): string | null =>
    el?.querySelector('.ui-label__title')?.textContent?.trim() ?? null;

  /**
   * The words a node SHOWS: a glyph-alone label's title is in the DOM, for
   * the accessibility tree, but never on screen, so it is taken out.
   */
  const visibleText = (el: Element | null | undefined): string => {
    const node = el?.cloneNode(true) as HTMLElement | undefined;
    node
      ?.querySelectorAll('[data-visually-hidden]')
      .forEach((hidden) => hidden.remove());
    return node?.textContent ?? '';
  };

  /**
   * A node's words, with the icons taken out.
   *
   * `ui-icon` renders inline SVG today (no text), but the helper still strips
   * the elements so the assertions stay about copy rather than about glyphs
   * whatever the rendering becomes.
   */
  /** What the service page's ✓ does — its accessible name (2026-11-06: the glyph alone shows). */
  const applyName = (host: HTMLElement) =>
    nameOf(find(host, 'staff-visit-service-apply')) ?? '';
  /** Whose picks the service page seats — its selected person chip (2026-11-06). */
  const servedFor = (host: HTMLElement) =>
    host
      .querySelector(
        '[data-testid="staff-visit-service-person"][aria-pressed="true"] .staff-visit__person-chip-label',
      )
      ?.textContent?.trim() ?? '';
  const text = (host: HTMLElement, testId: string) => {
    const node = find(host, testId)?.cloneNode(true) as HTMLElement | undefined;
    node?.querySelectorAll('ui-icon').forEach((icon) => icon.remove());
    return node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  };

  const click = (host: HTMLElement, testId: string) => {
    find(host, testId)?.click();
    fixture.detectChanges();
  };

  /**
   * A pick inside the OPEN menu. Every ladder row carries the same choice
   * menus, so an option's test id appears once per row; only the open
   * surface holds the one that means this row.
   */
  const pickOpen = (host: HTMLElement, testId: string) => {
    host
      .querySelector<HTMLElement>(
        `ui-menu[data-open] [data-testid="${testId}"]`,
      )
      ?.click();
    fixture.detectChanges();
  };

  /** The way back lives in the sheet shell's bar; here it is the public call. */
  const back = () => {
    fixture.componentInstance.pop();
    fixture.detectChanges();
  };

  /**
   * ⚠ REGRESSION. The frame's drag copy must reach the grid UNTRANSPILED.
   *
   * The grid fills `{{minutes}}` itself, once per pointer move. Sourcing that
   * string with `translate('staff.visit.minutes', { minutes: '{{minutes}}' })`
   * — passing the placeholder as its own value — makes Transloco substitute
   * the hole with itself and rescan the result forever. It is a synchronous
   * infinite loop inside `afterNextRender`, so the tab wedges with no error
   * and this suite hangs rather than fails. Asserting the RAW template is
   * what pins it: `translate()` cannot return this string by any argument.
   */
  /** The grid the frame draws into, for assertions about what it was handed. */
  function frameGrid(): StaffTimeGrid {
    const found = fixture.debugElement.query(By.directive(StaffTimeGrid));
    expect(found).not.toBeNull();
    return found.componentInstance as StaffTimeGrid;
  }

  /**
   * ⚠ The frame draws the WHOLE CIVIL DAY (owner ruling 2026-08-26).
   *
   * A hundred minutes was not merely a small view — the grid DROPS what falls
   * outside the window, so the afternoon was not in the frame at all and no
   * amount of scrolling or dragging could reach it. Widening it to the roster
   * plus a margin had the same shape one size larger. Midnight to midnight is
   * a constant, so it can never disagree with the roster and has no fallback
   * to get wrong; the shift is drawn INSIDE it as shaded closed hours.
   */
  it('hands the frame the whole civil day, whatever the roster says', () => {
    render();
    expect(frameGrid().uiWindow()).toEqual({ startMinute: 0, endMinute: 1440 });

    // The roster is 09:00–18:00 in the fixture and does not narrow it…
    render(
      visit({
        rosterStartMinute: trackMinute(540),
        rosterEndMinute: trackMinute(1080),
      }),
    );
    expect(frameGrid().uiWindow()).toEqual({ startMinute: 0, endMinute: 1440 });

    // …nor does a visit that starts before the shift, nor an unreadable one.
    render(
      visit({ startMinute: trackMinute(60), endMinute: trackMinute(105) }),
    );
    expect(frameGrid().uiWindow()).toEqual({ startMinute: 0, endMinute: 1440 });
  });

  it('does not draw the day shut when the roster reads across midnight', () => {
    // A chair rostered 14:00–00:00 arrives as 840 → 0, because the dashboard
    // reads that end as a wall-clock minute without anchoring it to the day.
    // Handed to the grid raw, an inverted window is DROPPED by `closedRuns`
    // and the whole frame paints as shut hours — under a visit sitting
    // squarely inside the shift.
    render(
      visit({
        rosterStartMinute: trackMinute(840),
        rosterEndMinute: trackMinute(0),
        startMinute: trackMinute(900),
        endMinute: trackMinute(945),
      }),
    );

    expect(frameGrid().columns()[0]?.open).toEqual([
      { startMinute: 0, endMinute: 1440 },
    ]);
  });

  /**
   * The barbers are participants, and two legs worked by one barber are ONE
   * participant — a visit is a list of legs, so the naive render says his
   * name once per service.
   */
  it('names each barber once, as one row, with no service on it', () => {
    const host = render(
      visit({
        legs: [
          {
            seatId: SeatId.of('a'),
            serviceId: ServiceId.of('svc-cut'),
            variantId: null,
            serviceLabel: 'Подстригване',
            durationMinutes: mins(30),
            priceLabel: '20,00 €',
            priceCents: cents(2000),
            currency: Currency.EUR,
            barberId: BarberId.of('ivan'),
            barberName: 'Иван',
            barberTone: 0,
            overridden: false,
          },
          {
            seatId: SeatId.of('b'),
            serviceId: ServiceId.of('svc-beard'),
            variantId: null,
            serviceLabel: 'Брада',
            durationMinutes: mins(15),
            priceLabel: '8,00 €',
            priceCents: cents(800),
            currency: Currency.EUR,
            barberId: BarberId.of('ivan'),
            barberName: 'Иван',
            barberTone: 0,
            overridden: false,
          },
        ],
      }),
    );

    // ONE row, not one per leg — and NO service on it: the ladder's own
    // services section says that a few rows down, and a participant that
    // repeats it says the same thing twice.
    expect(
      host.querySelectorAll('[data-testid="staff-visit-barber-ivan"]'),
    ).toHaveLength(1);
    // `И Иван` — the avatar's monogram rides in the row's own text.
    expect(text(host, 'staff-visit-barber-ivan')).toContain('Иван');
    expect(text(host, 'staff-visit-barber-ivan')).not.toContain('Подстригване');
  });

  /**
   * The barber picker is the SAME `ui-menu` the view toolbar's scope switcher
   * uses — portrait, tone badge, name, a check on the current one.
   *
   * ONE MENU PER ROW is what makes a split visit unambiguous: the menu on
   * Иван's row re-chairs Иван's legs and leaves Нико's alone. A single field
   * for the whole visit had to guess whose legs a pick meant.
   */
  it('hands the frame to the chair the visit was moved to', () => {
    // Owner, 2026-09-09: switching the barber must switch the frame to that
    // barber's day. The sheet reports its chair; the frame names it.
    fixture.componentRef.setInput('uiBarbers', [
      { id: 'ivan', label: 'Иван', tone: 0, avatarSrc: null },
      { id: 'stefan', label: 'Стефан', tone: 2, avatarSrc: null },
    ]);
    const host = render();
    const chairs: string[] = [];
    fixture.componentInstance.chairChanged.subscribe((id) => chairs.push(id));
    click(host, 'staff-visit-barber-ivan');
    click(host, 'staff-visit-barber-pick-stefan');
    expect(chairs.at(-1)).toBe('stefan');
    expect(text(host, 'staff-visit-frame-summary')).toContain('Стефан');
  });

  it('re-chairs from a menu, and only the row it was opened from', () => {
    fixture.componentRef.setInput('uiBarbers', [
      { id: 'ivan', label: 'Иван', tone: 0, avatarSrc: '/ivan.jpg' },
      { id: 'niko', label: 'Нико', tone: 1, avatarSrc: null },
      { id: 'stefan', label: 'Стефан', tone: 2, avatarSrc: null },
    ]);
    const host = render();

    // ⚠ THE PORTRAIT. `ui-avatar` falls back to a monogram whenever `uiSrc`
    // is absent, so a missing src does not fail — it quietly draws initials,
    // which is exactly how every barber here ended up wearing them.
    const face = find(host, 'staff-visit-barber-row-ivan')?.querySelector(
      'ui-avatar img, ui-avatar ui-async-image',
    );
    expect(face).not.toBeNull();

    // ≙ a menu Picker in a Form row: «Бръснар» leads, and the chair's
    // barber with the ⌃⌄ is the row's value, the picker's own trigger — no
    // hand-drawn ⌃⌄ on a row that is a button.
    const row = find(host, 'staff-visit-barber-row-ivan');
    expect(row?.tagName.toLowerCase()).toBe('li');
    expect(row?.hasAttribute('uitrailingdrops')).toBe(true);
    expect(
      row?.querySelector('ui-choice-menu')?.getAttribute('data-trigger'),
    ).toBe('rowValue');
    expect(text(host, 'staff-visit-barber-ivan-value')).toBe('Иван');
    expect(
      find(host, 'staff-visit-barber-ivan')?.getAttribute('aria-label'),
    ).toBe('Бръснар: Иван');
    expect(row?.querySelectorAll('ui-icon[uiName="field.popUp"]').length).toBe(
      1,
    );
    // The trigger is the picker's value, not a row-wide hand-built button.
    expect(
      find(host, 'staff-visit-barber-ivan')?.hasAttribute('uilistrow'),
    ).toBe(false);

    // The whole roster is offered, with a check against the current chair.
    click(host, 'staff-visit-barber-ivan');
    fixture.detectChanges();
    expect(
      host.querySelectorAll('[role="menuitemradio"]').length,
    ).toBeGreaterThan(2);

    click(host, 'staff-visit-barber-pick-stefan');
    fixture.detectChanges();

    expect(text(host, 'staff-visit-barber-stefan')).toContain('Стефан');
    expect(
      host.querySelector('[data-testid="staff-visit-barber-ivan"]'),
    ).toBeNull();
    // Нико's leg is untouched — the menu re-chaired the row it belongs to.
    expect(text(host, 'staff-visit-barber-niko')).toContain('Нико');
  });

  it('hands the focus to the new chair’s trigger: the old one left with its row', () => {
    fixture.componentRef.setInput('uiBarbers', [
      { id: 'ivan', label: 'Иван', tone: 0, avatarSrc: null },
      { id: 'stefan', label: 'Стефан', tone: 2, avatarSrc: null },
    ]);
    const host = render();
    document.body.appendChild(host);
    click(host, 'staff-visit-barber-ivan');
    fixture.detectChanges();
    click(host, 'staff-visit-barber-pick-stefan');
    fixture.detectChanges();
    // The menu hands the focus back to the trigger that opened it, and the
    // row keyed by Иван goes with it — the keyboard keeps its place.
    expect(find(host, 'staff-visit-barber-ivan')).toBeNull();
    expect(document.activeElement).toBe(
      find(host, 'staff-visit-barber-stefan'),
    );
    host.remove();
  });

  it('states the chair as a fact on a settled visit, in its place’s ink', () => {
    const host = render(
      visit({
        bookingStatus: BookingStatus.Cancelled,
        statusLabel: 'Отказан',
        resolution: {
          bookingStatus: BookingStatus.Cancelled,
          by: CancelledSide.Client,
          whenLabel: '11:51',
          detail: null,
        },
        primaryVerb: null,
      }),
    );
    const row = find(host, 'staff-visit-barber-ivan');
    expect(row?.tagName).toBe('LI');
    expect(row?.querySelector('ui-choice-menu')).toBeNull();
    const value = row?.querySelector('[uitrailing]');
    expect(value?.textContent?.trim()).toBe('Иван');
    // ≙ `LabeledContent` in a Form: the row's trailing slot gives a value
    // the secondary ink by its place, so the value restates no ink.
    expect(value?.hasAttribute('uiforegroundstyle')).toBe(false);
  });

  it('hands the frame the whole civil day, whatever the roster says', () => {
    render();
    expect(frameGrid().uiWindow()).toEqual({ startMinute: 0, endMinute: 1440 });

    // The roster is 09:00–18:00 in the fixture and does not narrow it…
    render(
      visit({
        rosterStartMinute: trackMinute(540),
        rosterEndMinute: trackMinute(1080),
      }),
    );
    expect(frameGrid().uiWindow()).toEqual({ startMinute: 0, endMinute: 1440 });

    // …nor does a visit that starts before the shift, nor an unreadable one.
    render(
      visit({ startMinute: trackMinute(60), endMinute: trackMinute(105) }),
    );
    expect(frameGrid().uiWindow()).toEqual({ startMinute: 0, endMinute: 1440 });
  });

  it('does not draw the day shut when the roster reads across midnight', () => {
    // A chair rostered 14:00–00:00 arrives as 840 → 0, because the dashboard
    // reads that end as a wall-clock minute without anchoring it to the day.
    // Handed to the grid raw, an inverted window is DROPPED by `closedRuns`
    // and the whole frame paints as shut hours — under a visit sitting
    // squarely inside the shift.
    render(
      visit({
        rosterStartMinute: trackMinute(840),
        rosterEndMinute: trackMinute(0),
        startMinute: trackMinute(900),
        endMinute: trackMinute(945),
      }),
    );

    expect(frameGrid().columns()[0]?.open).toEqual([
      { startMinute: 0, endMinute: 1440 },
    ]);
  });

  it('hands the frame its drag copy with the placeholder intact', async () => {
    const host = render();
    await fixture.whenStable();
    fixture.detectChanges();

    const grid = fixture.debugElement.query(By.directive(StaffTimeGrid));
    expect(grid).not.toBeNull();
    const copy = (grid.componentInstance as StaffTimeGrid).uiDragCopy();

    expect(copy.minutes).toBe('{{minutes}} мин');
    // Not the empty hole the no-argument call would have left behind.
    expect(copy.minutes).not.toBe(' мин');
    expect(host).toBeTruthy();
  });

  /*
   * THE REST OF THE BOOKING.
   *
   * This sheet frames ONE chair's share of a party, so it has to say when
   * there is more of it — otherwise a barber editing their own seat reads the
   * sheet as the whole visit and cannot reach the other half at all.
   */
  it('says nothing about a party on an ordinary one-person visit', () => {
    const host = render();
    expect(host.querySelector('[data-testid^="staff-visit-peer-"]')).toBeNull();
  });

  it('names the other chairs of a party, and pushes the sheet to one', () => {
    const host = render(
      visit({
        peers: [
          {
            rowId: 'appointment-1#stefan',
            clientLabel: 'Синът на Стоян',
            chairName: 'Стефан Илиев',
            chairTone: 3,
            timeLabel: '16:00 – 16:30',
          },
        ],
      }),
    );

    const testId = 'staff-visit-peer-appointment-1#stefan';
    const peer = find(host, testId);
    expect(peer).not.toBeNull();
    // The PERSON in that chair, not this sheet's client — on a party they are
    // different people, which is the whole reason the row is worth drawing.
    expect(text(host, testId)).toContain('Синът на Стоян');
    expect(text(host, testId)).toContain('Стефан Илиев');

    let picked: string | null = null;
    fixture.componentInstance.peerPicked.subscribe((id) => (picked = id));
    peer?.click();
    fixture.detectChanges();
    // The ROW's name, not the appointment's — the appointment names both
    // halves and could not say which one to re-frame on.
    expect(picked).toBe('appointment-1#stefan');
  });

  it('renders the ladder: participants, the framed day with its clock beneath it', () => {
    const host = render();

    // ⚠ The SUMMARY STRIP is gone (owner ruling 2026-08-27), and with it the
    // component's own name, `⋯` and `✕`. The shell carries a plain title and
    // a close button like every other sheet on this page; the strip
    // duplicated that job, carried a second dismiss, and — projected as one
    // element — could never reach the `sheet-accessory` slot, so the `✕` it
    // held scrolled away with the content.
    expect(
      host.querySelector('[data-testid="staff-visit-summary"]'),
    ).toBeNull();
    expect(host.querySelector('.staff-visit__strip')).toBeNull();
    expect(host.querySelector('[data-testid="staff-visit-close"]')).toBeNull();
    /*
     * ⚠ NO LARGE TITLE AT ALL (owner ruling 2026-09-04, reversing
     * 2026-08-27). The name is `Редактиране на час` on every visit — never
     * the answer to a question anybody opened this sheet with — and it was
     * spending a `largeTitle` block at the top of an eight-group ladder to
     * say it. The shell carries it in the bar permanently
     * (`titleAlwaysVisible`), and the `labelledBy` id moved to the
     * `[sheet-title]` span with it, which is the OWNER's markup and so is
     * asserted in the dashboard's suite, not here.
     */
    expect(host.querySelector('#staff-visit-title')).toBeNull();
    expect(find(host, 'staff-visit-large-title')).toBeNull();
    expect(host.querySelector('[uiSheetLargeTitle]')).toBeNull();
    // NOTHING TO TRACK (owner, 2026-09-09): an ordinary confirmed visit
    // has no state strip at all — the first thing under the thumb is the
    // chair. The head speaks only for a decision (see `the head of the
    // sheet`).
    expect(find(host, 'staff-visit-state')).toBeNull();
    expect(
      host
        .querySelector('.staff-visit__body > :first-child')
        ?.getAttribute('aria-label'),
    ).toBe('Бръснари');

    // ⚠ The overflow is ABSENT here (owner ruling 2026-09-04): this fixture's
    // graph allows nothing but the primary verb, and a `⋯` that opens on an
    // empty menu is the disabled promise this surface keeps refusing. When
    // the graph DOES allow more it is in the dock — see `the overflow`.
    expect(find(host, 'staff-visit-more')).toBeNull();

    // STATE → picture → clock → people (owner review 2026-09-08, moving the
    // frame up from under the participants): time is the second thing on
    // the sheet, with the two authored facts BELOW the frame and no `До`
    // field anywhere; the date navigator heads the frame.
    const order = [...host.querySelectorAll('[data-testid]')]
      .map((el) => el.getAttribute('data-testid'))
      .filter(
        (id): id is string =>
          id === 'staff-visit-barber-ivan' ||
          id === 'staff-visit-client-row-user-martin' ||
          id === 'staff-visit-frame' ||
          id === 'staff-visit-start',
      );
    // REVERSED AGAIN (owner, 2026-09-09): the people and the services come
    // BEFORE the frame — a barber picks what and for whom, and the duration
    // follows; the time is confirmed last. The barber row stays with the
    // clock, under the frame.
    // The chair comes first of all (owner, 2026-09-09): it decides which
    // services are on offer, so it is answered before the ladder is drawn.
    // …and the PEOPLE come after the time (owner, 2026-09-09): who it is
    // for is the last thing agreed — a walk-in has no name to give until
    // the cut is.
    // …and the typed pair sits ABOVE the picture (owner, 2026-09-09): the
    // figures are the truth, the frame beneath them is the check.
    expect(order).toEqual([
      'staff-visit-barber-ivan',
      'staff-visit-frame',
      'staff-visit-start',
      'staff-visit-client-row-user-martin',
    ]);
    // The Today chip is gone: the popover's own Днес does that job.
    expect(find(host, 'staff-visit-day-today')).toBeNull();

    // ⚠ The pill is INSIDE the frame now, so a document-order list would put
    // the ancestor first and say nothing. `contains` is the assertion that
    // actually encodes "the date navigator heads the picture".
    const frame = find(host, 'staff-visit-frame');
    const pill = find(host, 'staff-visit-day-pill');
    expect(pill && frame?.contains(pill)).toBe(true);
    // …and it heads it: the navigator precedes the grid inside the section.
    expect(
      (pill?.compareDocumentPosition(
        host.querySelector('lib-staff-time-grid') as Node,
      ) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // The barbers are PARTICIPANTS, named at the top with the services they
    // work — the frame's own chair header, which used to be the only place a
    // barber was named, is gone with the avatar that carried it.
    expect(text(host, 'staff-visit-barber-ivan')).toContain('Иван');
    expect(text(host, 'staff-visit-barber-niko')).toContain('Нико');
    expect(
      find(host, 'staff-visit-frame')?.querySelector(
        '.staff-frame__head ui-avatar',
      ),
    ).toBeNull();
    expect(host.querySelector('.staff-frame__owner')).toBeNull();
    expect(host.querySelector('lib-staff-time-grid')).not.toBeNull();

    // The pill is always value-bearing, and the calendar is closed until asked.
    expect(text(host, 'staff-visit-day-pill')).toContain('ср, 26.08');
    expect(
      find(host, 'staff-visit-day-pill')?.getAttribute('aria-expanded'),
    ).toBe('false');
    expect(find(host, 'staff-visit-calendar')).toBeNull();

    // The barber is named on a leg's line ONLY when he is not the chair.
    expect(text(host, 'staff-visit-leg-line-seat-cut')).toBe('30 мин');
    expect(text(host, 'staff-visit-leg-line-seat-beard')).toBe('15 мин · Нико');

    // No section eyebrows anywhere: a group's name is its aria-label.
    expect(host.querySelector('ui-section-header')).toBeNull();

    // No honesty footnote any more: nothing the sheet shows is unsaved
    // (owner, 2026-09-10 — the promotion left with its page).
    expect(find(host, 'staff-visit-not-built')).toBeNull();
  });

  it('carries the way off on the ladder row, and swipes to remove', () => {
    // One row is one seat (owner, 2026-09-10): the title with its variant
    // and a visible «−». No counter, no money — the
    // receipt says what a seat costs. No barber chip (2026-09-09): the
    // sheet is opened for a chair, and the chair row above is where it
    // changes.
    const host = render();
    const row = find(host, 'staff-visit-leg-seat-cut');
    expect(row?.tagName).toBe('LI');
    expect(row?.querySelector('ui-list-row')).not.toBeNull();
    expect(find(host, 'staff-visit-page')).toBeNull();
    expect(find(host, 'staff-visit-leg-barber-seat-cut')).toBeNull();
    expect(
      host.querySelector('[data-testid^="staff-visit-leg-count-"]'),
    ).toBeNull();
    expect(row?.textContent).not.toContain('20,00 €');
    // The way off is in sight, and named — HIG's alternative to a swipe.
    const remove = find(host, 'staff-visit-remove-leg-seat-cut');
    expect(remove?.tagName).toBe('BUTTON');
    expect(nameOf(remove)).toContain('Премахни услугата');

    // A stored seat offers no variant (BUG-2): no command would carry it. The
    // chip on an added seat is pinned in «a stored seat's person and variant».
    expect(find(host, 'staff-visit-leg-variant-seat-cut')).toBeNull();
    expect(find(host, 'staff-visit-leg-variant-seat-beard')).toBeNull();
    // This seat was stored without a variant: its title is the stored name.
    // (Read on screen: the «−»'s hidden name repeats it.)
    expect(visibleText(row)).toContain('Класическо подстригване');

    // The «−» removes the seat; the swipe's act is the row's swipe action
    // (≙ `.swipeActions` with a `Button(role: .destructive)`): red behind
    // the trailing edge, a glyph over «Премахни», named as the «−» is.
    const act = find(host, 'staff-visit-swipe-leg-seat-beard');
    expect(act?.tagName).toBe('BUTTON');
    expect(act?.getAttribute('data-role')).toBe('destructive');
    expect(act?.getAttribute('data-edge')).toBe('trailing');
    const swipe = act?.closest('ui-swipe-actions');
    expect(swipe?.querySelector('ui-list-row')).not.toBeNull();
    expect(
      find(host, 'staff-visit-leg-seat-beard')?.contains(swipe ?? null),
    ).toBe(true);
    expect(visibleText(act).trim()).toBe('Премахни');
    expect(act?.getAttribute('aria-label')).toBe(
      nameOf(find(host, 'staff-visit-remove-leg-seat-beard')),
    );
    click(host, 'staff-visit-remove-leg-seat-cut');
    expect(find(host, 'staff-visit-leg-seat-cut')).toBeNull();
    // The act runs the same removal: a full swipe presses it.
    click(host, 'staff-visit-swipe-leg-seat-beard');
    expect(find(host, 'staff-visit-leg-seat-beard')).toBeNull();
  });

  it('opens a service row for a focused act, and takes the Escape that puts it back away from the sheet', () => {
    const host = render();
    document.body.appendChild(host);
    const heard: string[] = [];
    // The sheet's own Escape listens on a box around the editor.
    host.addEventListener('keydown', (event) => heard.push(event.key));
    const act = find(host, 'staff-visit-swipe-leg-seat-beard');
    const swipe = act?.closest<HTMLElement>('ui-swipe-actions');

    // The keyboard path: Tab from the «−» lands on the act, which shows.
    act?.focus();
    fixture.detectChanges();
    expect(swipe?.getAttribute('data-swipe')).toBe('trailing');

    act?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      }),
    );
    fixture.detectChanges();
    expect(swipe?.style.getPropertyValue('--ui-swipe-offset')).toBe('0px');
    expect(heard).toEqual([]);
    // Focus goes back to the row, to the control Tab came from: the «−».
    expect(document.activeElement).toBe(
      find(host, 'staff-visit-remove-leg-seat-beard'),
    );
    // Nothing was removed, and the next Escape is the sheet's.
    expect(find(host, 'staff-visit-leg-seat-beard')).not.toBeNull();
    find(host, 'staff-visit-remove-leg-seat-beard')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(heard).toEqual(['Escape']);
    host.remove();
  });

  it('hands focus on when a focused service row leaves: to the «−» of the row below, then to the add row', () => {
    const host = render();
    document.body.appendChild(host);
    // The keyboard path: Tab reaches the act, Return presses it.
    const act = find(host, 'staff-visit-swipe-leg-seat-cut');
    act?.focus();
    fixture.detectChanges();
    act?.click();
    fixture.detectChanges();
    expect(find(host, 'staff-visit-leg-seat-cut')).toBeNull();
    expect(document.activeElement).toBe(
      find(host, 'staff-visit-remove-leg-seat-beard'),
    );

    // The last row's «−»: the add row takes its place.
    click(host, 'staff-visit-remove-leg-seat-beard');
    expect(find(host, 'staff-visit-leg-seat-beard')).toBeNull();
    expect(document.activeElement).toBe(find(host, 'staff-visit-add-service'));
    host.remove();
  });

  it('leaves focus alone when a row goes by a tap that never focused it', () => {
    const host = render();
    document.body.appendChild(host);
    const add = find(host, 'staff-visit-add-service');
    add?.focus();
    click(host, 'staff-visit-swipe-leg-seat-cut');
    expect(find(host, 'staff-visit-leg-seat-cut')).toBeNull();
    expect(document.activeElement).toBe(add);
    host.remove();
  });

  describe('a stored seat’s person and variant are read, never offered (BUG-1, BUG-2)', () => {
    const party = () =>
      visit({
        people: [
          {
            id: 'user-martin',
            label: 'Мартин Илиев',
            phone: null,
            phoneHref: null,
            meta: null,
            email: null,
          },
          {
            id: 'user-petar',
            label: 'Петър Ганев',
            phone: null,
            phoneHref: null,
            meta: null,
            email: null,
          },
        ] as unknown as VisitEditorVm['people'],
      });

    it('hands focus back from an added seat’s act to its «−», past its person and variant chips', () => {
      const host = render(party());
      document.body.appendChild(host);
      click(host, 'staff-visit-add-service');
      click(host, 'staff-visit-service-cut:short');
      click(host, 'staff-visit-service-apply');
      const row = host.querySelector<HTMLElement>(
        '[data-testid^="staff-visit-leg-draft-"]',
      );
      const seat =
        row?.dataset['testid']?.replace('staff-visit-leg-', '') ?? '';
      expect(find(host, `staff-visit-leg-person-${seat}`)).not.toBeNull();
      expect(find(host, `staff-visit-leg-variant-${seat}`)).not.toBeNull();

      // Shift+Tab from the act would land on the «−»; Escape lands there too.
      const act = find(host, `staff-visit-swipe-leg-${seat}`);
      act?.focus();
      fixture.detectChanges();
      act?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      );
      fixture.detectChanges();
      expect(document.activeElement).toBe(
        find(host, `staff-visit-remove-leg-${seat}`),
      );
      host.remove();
    });

    it('hands focus on when a focused person leaves: to the one below, whose row is all that is left', () => {
      const host = render(party());
      document.body.appendChild(host);
      const remove = find(host, 'staff-visit-remove-client-user-martin');
      remove?.focus();
      click(host, 'staff-visit-remove-client-user-martin');
      expect(find(host, 'staff-visit-client-user-martin-swipe')).toBeNull();
      // The last person offers no «−»: their row takes the focus.
      expect(find(host, 'staff-visit-remove-client-user-petar')).toBeNull();
      expect(document.activeElement).toBe(
        find(host, 'staff-visit-client-row-user-petar'),
      );
      host.remove();
    });

    it('draws no «За кого» menu on a stored seat, and prints whose seat it is', () => {
      const host = render(party());
      expect(find(host, 'staff-visit-leg-person-seat-cut')).toBeNull();
      expect(
        host.querySelector(
          '[data-testid^="staff-visit-leg-seat-cut"] ui-choice-menu',
        ),
      ).toBeNull();
      expect(text(host, 'staff-visit-leg-line-seat-cut')).toContain(
        'Мартин Илиев',
      );
    });

    it('draws no variant menu on a stored seat, and prints the variant it holds', () => {
      const host = render(
        visit({
          legs: visit().legs.map((leg) =>
            leg.seatId === SeatId.of('seat-cut')
              ? { ...leg, variantId: ServiceVariantId.of('short') }
              : leg,
          ),
        }),
      );
      expect(find(host, 'staff-visit-leg-variant-seat-cut')).toBeNull();
      expect(text(host, 'staff-visit-leg-line-seat-cut')).toContain(
        'Къса коса',
      );
    });

    describe('the person holding a stored seat stays (BUG-1, its second path)', () => {
      const SECTION = [
        {
          id: 'recent',
          label: 'Скорошни',
          clients: [
            {
              id: draftPersonKey('user-petar'),
              label: 'Петър Ганев',
              phone: null,
              phoneHref: null,
              meta: null,
              email: null,
            },
          ],
        },
      ];
      const martinRow = (host: HTMLElement) =>
        find(host, 'staff-visit-picked-user-martin') as HTMLButtonElement;
      const legsOfCommit = (host: HTMLElement) => {
        const commits: VisitEditorCommit[] = [];
        fixture.componentInstance.committed.subscribe((commit) =>
          commits.push(commit),
        );
        click(host, 'staff-visit-save');
        return commits[0]?.legs ?? [];
      };

      it('reads him on the add-client page: ticked, and no way to untick him', () => {
        fixture.componentRef.setInput('uiClientSections', SECTION);
        const host = render();
        click(host, 'staff-visit-add-client');
        expect(martinRow(host).disabled).toBe(true);
        expect(martinRow(host).getAttribute('aria-checked')).toBe('true');
      });

      it('never hands his seat to the next person ticked: the draft stays his, and clean', () => {
        fixture.componentRef.setInput('uiClientSections', SECTION);
        const host = render();
        click(host, 'staff-visit-add-client');
        // The tap a disabled row swallows, and the door behind it.
        (
          fixture.componentInstance as unknown as {
            toggleClient: (option: { id: string }) => void;
          }
        ).toggleClient({ id: draftPersonKey('user-martin') });
        fixture.detectChanges();
        expect(martinRow(host)).not.toBeNull();
        click(host, 'staff-visit-client-user-petar');
        back();
        expect(text(host, 'staff-visit-leg-line-seat-cut')).toContain(
          'Мартин Илиев',
        );
        expect(text(host, 'staff-visit-leg-line-seat-cut')).not.toContain(
          'Петър Ганев',
        );
      });

      it('still takes another person, for a seat added for them', () => {
        fixture.componentRef.setInput('uiClientSections', SECTION);
        const host = render();
        click(host, 'staff-visit-add-client');
        click(host, 'staff-visit-client-user-petar');
        back();
        click(host, 'staff-visit-choose-service');
        click(host, 'staff-visit-service-beard');
        click(host, 'staff-visit-service-apply');
        const legs = legsOfCommit(host);
        expect(legs.map((leg) => leg.clientId)).toEqual([
          'user-martin',
          'user-martin',
          'user-petar',
        ]);
      });

      it('lets go of him once «−» has taken his stored seats: that swap saves, as an added seat', () => {
        fixture.componentRef.setInput('uiClientSections', SECTION);
        const host = render();
        click(host, 'staff-visit-remove-leg-seat-cut');
        click(host, 'staff-visit-add-client');
        expect(martinRow(host).disabled).toBe(true);
        back();
        click(host, 'staff-visit-remove-leg-seat-beard');
        click(host, 'staff-visit-add-client');
        expect(martinRow(host).disabled).toBe(false);
        click(host, 'staff-visit-picked-user-martin');
        click(host, 'staff-visit-client-user-petar');
        back();
        click(host, 'staff-visit-choose-service');
        click(host, 'staff-visit-service-beard');
        click(host, 'staff-visit-service-apply');
        const legs = legsOfCommit(host);
        expect(legs).toHaveLength(1);
        expect(legs[0]?.clientId).toBe('user-petar');
        expect(legs[0]?.seatId.startsWith('draft-')).toBe(true);
        expect(
          draftOfSheet(fixture.componentInstance).clients.map(
            (client) => client.id,
          ),
        ).toEqual(['user-petar']);
      });

      it('lets a party’s person leave with his stored seats: that really saves', () => {
        const host = render(party());
        click(host, 'staff-visit-add-client');
        expect(martinRow(host).disabled).toBe(false);
        expect(
          (find(host, 'staff-visit-picked-user-petar') as HTMLButtonElement)
            .disabled,
        ).toBe(false);
      });

      it('leaves a new visit’s last person free to go', () => {
        const host = render(
          visit({
            appointmentId: null,
            rowId: '',
            people: party().people?.slice(0, 1),
          }),
        );
        click(host, 'staff-visit-add-client');
        expect(martinRow(host).disabled).toBe(false);
        click(host, 'staff-visit-picked-user-martin');
        expect(martinRow(host)).toBeNull();
      });

      it('never hands a stored seat with nobody on it to the first person ticked', () => {
        fixture.componentRef.setInput('uiClientSections', SECTION);
        const host = render(visit({ clientLabel: '', people: [] }));
        click(host, 'staff-visit-add-client');
        click(host, 'staff-visit-client-user-petar');
        back();
        expect(text(host, 'staff-visit-leg-line-seat-cut') ?? '').not.toContain(
          'Петър Ганев',
        );
        expect(
          draftOfSheet(fixture.componentInstance)
            .legs.map((leg) => leg.clientId)
            .every((id) => id === VisitDraftSystem.PLACEHOLDER_CLIENT_ID),
        ).toBe(true);
      });
    });

    it('keeps both on a seat the sheet just added, which saves with them', () => {
      const host = render(party());
      click(host, 'staff-visit-add-service');
      click(host, 'staff-visit-service-cut:short');
      click(host, 'staff-visit-service-apply');
      const row = host.querySelector<HTMLElement>(
        '[data-testid^="staff-visit-leg-draft-"]',
      );
      const seat =
        row?.dataset['testid']?.replace('staff-visit-leg-', '') ?? '';
      expect(find(host, `staff-visit-leg-person-${seat}`)).not.toBeNull();
      const variant = find(host, `staff-visit-leg-variant-${seat}`);
      expect(variant).not.toBeNull();
      expect(variant?.hasAttribute('data-icon-only')).toBe(true);
      expect(visibleText(variant)).not.toContain('Къса коса');
      expect(nameOf(variant)).toContain('Къса коса');
    });

    it('takes a pick on an added seat: its minutes, its name on the chip, the variant under the service', () => {
      const host = render();
      click(host, 'staff-visit-add-service');
      click(host, 'staff-visit-service-cut:short');
      click(host, 'staff-visit-service-apply');
      const row = host.querySelector<HTMLElement>(
        '[data-testid^="staff-visit-leg-draft-"]',
      );
      const seat =
        row?.dataset['testid']?.replace('staff-visit-leg-', '') ?? '';
      const variant = () => find(host, `staff-visit-leg-variant-${seat}`);
      expect(nameOf(variant())).toContain('Къса коса');

      click(host, `staff-visit-leg-variant-${seat}`);
      pickOpen(host, 'staff-visit-variant-pick-long');

      // The chip's name follows the pick; the chip itself stays an icon.
      expect(nameOf(variant())).toContain('Дълга коса');
      expect(visibleText(variant())).not.toContain('Дълга коса');
      // The variant is a DESCRIPTION: under the service, not welded to it —
      // read on screen, since the chips' hidden names repeat both and the
      // «−»'s spoken name keeps them joined as the catalogue does.
      expect(visibleText(row)).toContain('Подстригване');
      expect(visibleText(row)).toContain('Дълга коса');
      expect(visibleText(row)).not.toContain('Подстригване · Дълга коса');
      // The pick brought its minutes, said on the line of a multi-service visit.
      expect(text(host, `staff-visit-leg-line-${seat}`)).toContain('45 мин');
    });

    it('keeps both on every seat of a visit not yet saved, a rebooking’s included', () => {
      const host = render(
        visit({
          appointmentId: null,
          rowId: '',
          people: party().people,
          legs: visit().legs.map((leg) => ({
            ...leg,
            variantId: ServiceVariantId.of('short'),
            serviceId: ServiceId.of('cut'),
          })),
        }),
      );
      expect(find(host, 'staff-visit-leg-person-seat-cut')).not.toBeNull();
      expect(find(host, 'staff-visit-leg-variant-seat-cut')).not.toBeNull();
    });
  });

  it('moves the derived end when the visit gets longer, and leaves the price alone', () => {
    const host = render();
    const duration = () =>
      find(host, 'staff-visit-duration') as HTMLInputElement;
    expect(duration().value).toBe('45');
    // Length is the VISIT's now (the leg page is retired): the typed figure
    // pins the whole span, the end follows as a computation, the price
    // stays what the seats say.
    duration().value = '75';
    duration().dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(duration().value).toBe('75');
    expect(text(host, 'staff-visit-frame-summary')).toContain('11:15');
    expect(text(host, 'staff-visit-total-figure')).toBe('28,00 €');
  });

  describe('adding a service', () => {
    const page = (host: HTMLElement) => find(host, 'staff-visit-page');
    const onPage = (host: HTMLElement) =>
      page(host)?.getAttribute('data-visit-page') === 'service';
    /** The catalogue's PICKS — the cover cards, not the dock's own buttons. */
    const PICKS = 'cr-service-card[data-testid^="staff-visit-service-"]';
    const rows = (host: HTMLElement) => host.querySelectorAll(PICKS).length;
    const query = (host: HTMLElement) =>
      find(host, 'staff-visit-service-query') as HTMLInputElement | null;

    // ONE SEARCH GRAMMAR (owner, 2026-09-24: "I like how the client sheet
    // on input focus collapses the title — this should be done in adding a
    // service and other places").
    it("folds the catalogue's title while its search is engaged, says «nothing matched» as the search's own figure, and lets the keyboard go on Return", () => {
      const host = render();
      click(host, 'staff-visit-add-service');
      const editor = fixture.componentInstance;
      const head = () =>
        host.querySelector('[data-visit-page="service"] ui-sheet-headline');
      const field = find(host, 'staff-visit-service-query') as HTMLInputElement;
      expect(editor.searchEngaged()).toBe(false);
      expect(head()?.hasAttribute('data-folded')).toBe(false);

      field.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      expect(editor.searchEngaged()).toBe(true);
      expect(head()?.hasAttribute('data-folded')).toBe(true);

      field.value = 'щщщ';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      const empty = find(host, 'staff-visit-service-empty');
      expect(empty?.tagName).toBe('FIGURE');
      expect(empty?.querySelector('ui-icon')).not.toBeNull();

      // Return: the keyboard goes, the query stands, the title stays folded.
      field.focus();
      const enter = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });
      field.dispatchEvent(enter);
      field.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(enter.defaultPrevented).toBe(true);
      expect(document.activeElement).not.toBe(field);
      expect(head()?.hasAttribute('data-folded')).toBe(true);

      // Emptied and left, it comes back; a page re-opened starts unfolded.
      field.value = '';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(head()?.hasAttribute('data-folded')).toBe(false);
    });

    it('gives every page one head: the title and at most one line, in the DS headline', () => {
      const host = render();
      for (const door of [
        'staff-visit-add-service',
        'staff-visit-add-client',
      ]) {
        click(host, door);
        const title = host.querySelector('#staff-visit-page-title');
        expect(title?.closest('ui-sheet-headline')).not.toBeNull();
        fixture.componentInstance.pop();
        fixture.detectChanges();
      }
    });

    it('pushes the catalogue as a page — searchable, picked on tap, the dock adding — never a menu or a sheet', () => {
      // Owner, 2026-09-17: "adding a service → push sheet / page".
      const host = render();
      const add = find(host, 'staff-visit-add-service');
      expect(add?.getAttribute('aria-haspopup')).toBeNull();
      expect(
        add?.querySelector('[uileading] ui-icon[data-name="action.add"]'),
      ).not.toBeNull();
      expect(page(host)).toBeNull();
      expect(query(host)).toBeNull();

      click(host, 'staff-visit-add-service');
      expect(onPage(host)).toBe(true);
      expect(fixture.componentInstance.depth()).toBe(1);
      expect(fixture.componentInstance.pageTitle()).toBe('Добави услуга');
      expect(
        host.querySelector('#staff-visit-page-title')?.textContent?.trim(),
      ).toBe('Добави услуга');
      expect(
        host.querySelector('ui-modal-sheet, ui-menu[data-open]'),
      ).toBeNull();

      // The search is AT THE THUMB, in the dock — the search sheet's own
      // place (owner, 2026-11-06) — and NOT focused: a catalogue this size
      // is scanned first.
      const field = query(host);
      expect(field?.closest('.staff-visit__dock')).not.toBeNull();
      expect(field?.closest('[data-testid="staff-visit-page"]')).toBeNull();
      expect(document.activeElement).not.toBe(field);

      // Each service a COVER CARD, the search sheet's (owner, 2026-11-06):
      // the service's name under the cover and its variant beneath — no
      // minutes, no price. The person's OWN services open ticked (owner,
      // 2026-11-06: "pre-checked the service that is already applied"), a
      // tick each and never a count (owner, 2026-11-06); nothing has
      // changed, so the dock's ✓ stays.
      const items = [...host.querySelectorAll(PICKS)];
      expect(items.length).toBe(CATALOGUE.length);
      expect(
        host.querySelectorAll(`${PICKS}[data-checked]`).length,
      ).toBeGreaterThan(0);
      expect(host.querySelector('ui-count-stepper')).toBeNull();
      expect(items[0]?.textContent).toContain(CATALOGUE[0]?.serviceLabel ?? '');
      expect(items[0]?.textContent).toContain(CATALOGUE[0]?.variantLabel ?? '');
      expect(items[0]?.textContent).not.toContain(CATALOGUE[0]?.label);
      expect(items[0]?.textContent).not.toContain('мин');
      expect(find(host, 'staff-visit-service-apply')).toBeNull();
      const done = find(host, 'staff-visit-page-done');
      expect(done).not.toBeNull();
      // The ✓ stands in the bar (R14: its template is declared there), so
      // it takes the bar's size and look, the page's Done drawn prominent —
      // nothing written on it but its role — and docks as the bar's
      // primary, on the thumb rail.
      expect(done?.dataset['uiContext']).toBe('floatingBar');
      expect(done?.dataset['role']).toBe('confirm');
      expect(done?.dataset['controlSize']).toBe('large');
      expect(done?.dataset['buttonStyle']).toBe('borderedProminent');
      expect(done?.hasAttribute('data-icon-only')).toBe(true);
      expect(done?.hasAttribute('data-primary-action')).toBe(true);
      expect(done?.parentElement?.tagName).toBe('UI-SHEET-ACTION-BAR');
      // The ✓ pops the page.
      click(host, 'staff-visit-page-done');
      expect(page(host)).toBeNull();
    });

    it('ticks on tap — one seat per service per person, no counter — and the dock sets the ticks', () => {
      // Owner, 2026-11-06: "the counter makes no sense — you cannot book the
      // same service twice; another of the same is another client". A card
      // is a TICK: on, or off again; the dock applies.
      const host = render();
      const LEG_ROWS = 'li[data-testid^="staff-visit-leg-"]';
      const legsBefore = host.querySelectorAll(LEG_ROWS).length;
      const wash = () => find(host, 'staff-visit-service-wash');

      click(host, 'staff-visit-add-service');
      if (!wash()) throw new Error('no wash in the catalogue');
      click(host, 'staff-visit-service-wash');
      // Ticked, not seated: the card's ring is a ✓, no stepper under it,
      // the dock promises «Добави», the ladder waits.
      expect(onPage(host)).toBe(true);
      expect(wash()?.hasAttribute('data-checked')).toBe(true);
      expect(wash()?.hasAttribute('data-selected')).toBe(true);
      expect(host.querySelector('ui-count-stepper')).toBeNull();
      expect(applyName(host)).toBe('Добави');
      expect(
        find(host, 'staff-visit-service-apply')?.getAttribute(
          'data-button-style',
        ),
      ).toBe('borderedProminent');
      // The ✓ itself, never a label that grows (owner, 2026-11-06: "the
      // check icon is enough — it does not cause shrinks").
      expect(
        find(host, 'staff-visit-service-apply')?.hasAttribute('data-icon-only'),
      ).toBe(true);
      expect(find(host, 'staff-visit-page-done')).toBeNull();
      // (The ladder is behind the page; nothing is seated until the act.)
      expect(host.hasAttribute('data-dirty')).toBe(false);

      // A second tap takes the tick off: the card plain, the dock's ✓ back.
      click(host, 'staff-visit-service-wash');
      expect(wash()?.hasAttribute('data-checked')).toBe(false);
      expect(find(host, 'staff-visit-service-apply')).toBeNull();
      expect(find(host, 'staff-visit-page-done')).not.toBeNull();

      // Ticked again, and «Добави» seats it: the seat is on the ladder, the
      // page is gone.
      click(host, 'staff-visit-service-wash');
      click(host, 'staff-visit-service-apply');
      expect(host.querySelectorAll(LEG_ROWS).length).toBe(legsBefore + 1);
      expect(page(host)).toBeNull();
      expect(host.hasAttribute('data-dirty')).toBe(true);

      // Next time the page opens on what the person HAS (owner,
      // 2026-11-06: "pre-checked the service that is already applied"): the
      // wash ticked, and with nothing changed the dock keeps its ✓.
      click(host, 'staff-visit-add-service');
      expect(wash()?.hasAttribute('data-checked')).toBe(true);
      expect(find(host, 'staff-visit-service-apply')).toBeNull();
      // Two more, seated together.
      click(host, 'staff-visit-service-fade');
      click(host, 'staff-visit-service-cut:long');
      expect(applyName(host)).toBe('Добави 2 услуги');
      click(host, 'staff-visit-service-apply');
      expect(host.querySelectorAll(LEG_ROWS).length).toBe(legsBefore + 3);

      // Changes not applied go with the page: the shell's ‹ leaves the
      // ladder as it was.
      click(host, 'staff-visit-add-service');
      click(host, 'staff-visit-service-wash');
      back();
      expect(page(host)).toBeNull();
      expect(host.querySelectorAll(LEG_ROWS).length).toBe(legsBefore + 3);

      // A card ticked OFF takes its seat off: «Приложи», not «Добави».
      click(host, 'staff-visit-add-service');
      expect(wash()?.hasAttribute('data-checked')).toBe(true);
      click(host, 'staff-visit-service-wash');
      expect(applyName(host)).toBe('Приложи');
      click(host, 'staff-visit-service-apply');
      expect(host.querySelectorAll(LEG_ROWS).length).toBe(legsBefore + 2);
    });

    it('takes a letter typed anywhere into its search while the page is up — and stops listening once it is gone', () => {
      const host = render();
      click(host, 'staff-visit-add-service');
      // Focus is on the page, not in the field — where a push leaves it.
      // The key still lands in the field.
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ф', bubbles: true }),
      );
      fixture.detectChanges();
      expect(query(host)?.value).toBe('ф');
      expect(document.activeElement).toBe(query(host));
      expect(rows(host)).toBeLessThan(CATALOGUE.length);
      // Typing IN the field is its own business — no doubled letter.
      query(host)?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'е', bubbles: true }),
      );
      expect(query(host)?.value).toBe('ф');

      // Gone with the page, the document is left alone.
      back();
      expect(page(host)).toBeNull();
      expect(query(host)).toBeNull();
      expect(() => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'х', bubbles: true }),
        );
        fixture.detectChanges();
      }).not.toThrow();
      expect(host.hasAttribute('data-dirty')).toBe(false);
    });

    it('opens on the whole catalogue every time, whatever was typed last', () => {
      const host = render();
      click(host, 'staff-visit-add-service');
      const field = query(host);
      if (!field) throw new Error('no search on the page');
      field.value = 'фейд';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(rows(host)).toBeLessThan(CATALOGUE.length);
      back();
      click(host, 'staff-visit-add-service');
      expect(query(host)?.value).toBe('');
      expect(rows(host)).toBe(CATALOGUE.length);
    });

    /*
     * ADD-ONS (2026-12-18): a pomade sold only beside a cut, a face massage
     * only beside a beard (`AddOnSystem.offeredWith`, carried on each
     * option); a wash offers none. The visit holds a cut in Иван's chair
     * and a beard in Нико's.
     */
    describe('a seat’s add-ons', () => {
      const POMADE = ServiceId.of('pomade');
      const MASSAGE = ServiceId.of('massage');
      const WITH_ADD_ONS: readonly VisitEditorServiceOption[] = [
        ...CATALOGUE.map((option) =>
          option.serviceId === ServiceId.of('cut')
            ? { ...option, addOnIds: [POMADE] }
            : option.serviceId === ServiceId.of('beard')
              ? { ...option, addOnIds: [MASSAGE] }
              : { ...option, addOnIds: [] },
        ),
        {
          id: 'pomade',
          serviceId: POMADE,
          variantId: null,
          label: 'Стилизиране с помада',
          minutes: mins(5),
          priceLabel: '5,00 €',
          priceCents: cents(500),
          currency: Currency.EUR,
          upsellOnly: true,
          addOnIds: [],
        },
        {
          id: 'massage',
          serviceId: MASSAGE,
          variantId: null,
          label: 'Масаж на лицето',
          minutes: mins(10),
          priceLabel: '7,00 €',
          priceCents: cents(700),
          currency: Currency.EUR,
          upsellOnly: true,
          addOnIds: [],
        },
      ];
      const withAddOns = (vm: VisitEditorVm = visit()) => {
        const host = render(vm);
        fixture.componentRef.setInput('uiServices', WITH_ADD_ONS);
        fixture.detectChanges();
        return host;
      };
      const legsOfCommit = (host: HTMLElement) => {
        const commits: VisitEditorCommit[] = [];
        fixture.componentInstance.committed.subscribe((commit) =>
          commits.push(commit),
        );
        click(host, 'staff-visit-save');
        return commits[0]?.legs ?? [];
      };

      it('offers the add-ons of each seat’s service above the catalogue, timed and priced, and never twice', () => {
        const host = withAddOns();
        click(host, 'staff-visit-add-service');
        const cut = find(host, 'staff-visit-add-ons-seat-cut');
        const beard = find(host, 'staff-visit-add-ons-seat-beard');
        expect(text(host, 'staff-visit-add-ons-seat-cut')).toContain(
          'Добавки към „Подстригване“',
        );
        expect(
          cut?.querySelector('[data-testid="staff-visit-add-on-pomade"]')
            ?.textContent,
        ).toContain('5 мин · 5,00 €');
        expect(
          beard?.querySelector('[data-testid="staff-visit-add-on-massage"]'),
        ).not.toBeNull();
        // The runs head the page, the catalogue under its own heading —
        // and an add-on a run offers is not offered again below it.
        const list = find(host, 'staff-visit-service-list');
        expect(cut).not.toBeNull();
        expect(
          list === null
            ? 0
            : (cut?.compareDocumentPosition(list) ?? 0) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(text(host, 'staff-visit-service-list-title')).toBe('Услуги');
        expect(find(host, 'staff-visit-service-pomade')).toBeNull();
        expect(find(host, 'staff-visit-service-massage')).toBeNull();
        expect(rows(host)).toBe(CATALOGUE.length);
      });

      it('offers none for a service that has none', () => {
        const host = withAddOns(
          visit({
            legs: [
              {
                seatId: SeatId.of('seat-wash'),
                serviceId: ServiceId.of('wash'),
                variantId: null,
                serviceLabel: 'Измиване',
                durationMinutes: mins(10),
                priceCents: cents(500),
                currency: Currency.EUR,
                priceLabel: '5,00 €',
                barberId: BarberId.of('ivan'),
                barberName: 'Иван',
                barberTone: 0,
                overridden: false,
              },
            ],
          }),
        );
        click(host, 'staff-visit-add-service');
        expect(
          host.querySelector('[data-testid^="staff-visit-add-ons-"]'),
        ).toBeNull();
        expect(find(host, 'staff-visit-service-list-title')).toBeNull();
        // Nothing to place one beside: the add-ons stay in the catalogue,
        // as every service does for the staff.
        expect(find(host, 'staff-visit-service-pomade')).not.toBeNull();
      });

      it('seats a picked add-on right after its service, in that service’s chair', () => {
        const host = withAddOns();
        click(host, 'staff-visit-add-service');
        click(host, 'staff-visit-add-on-massage');
        click(host, 'staff-visit-add-on-pomade');
        expect(
          find(host, 'staff-visit-add-on-massage')?.hasAttribute(
            'data-checked',
          ),
        ).toBe(true);
        expect(applyName(host)).toBe('Добави 2 услуги');
        click(host, 'staff-visit-service-apply');
        const legs = legsOfCommit(host);
        expect(
          legs.map((leg) => [String(leg.serviceId), String(leg.barberId)]),
        ).toEqual([
          ['cut', 'ivan'],
          ['pomade', 'ivan'],
          ['beard', 'niko'],
          ['massage', 'niko'],
        ]);
        expect(new Set(legs.map((leg) => leg.clientId)).size).toBe(1);
      });

      it('seats an add-on ticked with its service in one go right after it', () => {
        const host = withAddOns(visit({ legs: [] }));
        click(host, 'staff-visit-add-service');
        click(host, 'staff-visit-service-pomade');
        click(host, 'staff-visit-service-wash');
        click(host, 'staff-visit-service-cut:short');
        click(host, 'staff-visit-service-apply');
        expect(
          legsOfCommit(host).map((leg) => [
            String(leg.serviceId),
            String(leg.barberId),
          ]),
        ).toEqual([
          ['wash', 'ivan'],
          ['cut', 'ivan'],
          ['pomade', 'ivan'],
        ]);
      });
    });
  });

  /*
   * ── THE DRAFT SURVIVES A NEW VM ───────────────────────────────────────
   *
   * The draft is reseeded when the SUBJECT changes and never otherwise. That
   * was always the intent and it was not the behaviour: `linkedSignal`
   * re-derives when its source's DEPENDENCIES change, not only when the
   * source's value does, so any fresh `VisitEditorVm` object wiped what the
   * barber had typed while the appointment id beside it stayed identical.
   *
   * It was silent because `nowMinute` is on the VM and ticks every sixty
   * seconds: a draft left open across a minute boundary reset itself, and a
   * suite that never pushes a second VM could not see it.
   */
  describe('the draft', () => {
    it('survives a new VM for the same appointment', () => {
      const host = render();

      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();
      expect(host.getAttribute('data-draft-day')).toBe('2026-08-27');
      expect(host.hasAttribute('data-dirty')).toBe(true);

      // The clock ticks: same appointment, new object, one volatile field.
      fixture.componentRef.setInput(
        'vm',
        visit({ now: nowOn('2026-08-26', 601) }),
      );
      fixture.detectChanges();

      expect(host.getAttribute('data-draft-day')).toBe('2026-08-27');
      expect(host.hasAttribute('data-dirty')).toBe(true);
    });

    it('is reseeded when the sheet is handed a different appointment', () => {
      const host = render();

      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();
      expect(host.getAttribute('data-draft-day')).toBe('2026-08-27');

      fixture.componentRef.setInput(
        'vm',
        visit({ appointmentId: AppointmentId.of('appointment-2') }),
      );
      fixture.detectChanges();

      expect(host.getAttribute('data-draft-day')).toBe('2026-08-26');
      expect(host.hasAttribute('data-dirty')).toBe(false);
    });

    /*
     * Re-dating is a CHANGE. The seed used to be fed from the drafted day
     * itself, so it moved with the value it was measuring and `dirty` stayed
     * false — no discard control, and any future `Запази` would have had
     * nothing to tell it the booking had moved.
     */
    it('counts a moved day as dirty', () => {
      const host = render();
      expect(host.hasAttribute('data-dirty')).toBe(false);

      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();
      expect(host.hasAttribute('data-dirty')).toBe(true);
      // The dock's one commit appears with the change it would commit.
      expect(find(host, 'staff-visit-save')).not.toBeNull();

      find(host, 'staff-visit-day-prev')?.click();
      fixture.detectChanges();
      expect(host.hasAttribute('data-dirty')).toBe(false);
    });
  });

  /*
   * ── THE FRAME FOLLOWS THE PILL ────────────────────────────────────────
   *
   * The frame is fed by the VM, which the parent computes from the day the
   * AGENDA is showing — so stepping the pill moved the draft and left the
   * picture behind. The day has to cross the boundary for the parent to keep
   * it live and hand back the right lane.
   */
  describe('the drafted day', () => {
    it('is published whenever it moves, and on open', () => {
      const seen: string[] = [];
      fixture.componentRef.setInput('vm', visit());
      fixture.componentRef.setInput('uiServices', CATALOGUE);
      fixture.componentInstance.dayChanged.subscribe((day) => seen.push(day));
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;

      // On open, so the parent never has to guess the starting day.
      expect(seen).toEqual(['2026-08-26']);

      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();
      expect(seen.at(-1)).toBe('2026-08-27');

      find(host, 'staff-visit-day-prev')?.click();
      fixture.detectChanges();
      expect(seen.at(-1)).toBe('2026-08-26');
    });

    /*
     * An EFFECT on the draft, not an emit in each handler: there are four
     * ways the day moves — three buttons and the month grid — and the month
     * grid is the one a per-handler emit would have missed.
     */
    it('publishes a day picked from the month grid too', () => {
      const seen: string[] = [];
      fixture.componentRef.setInput('vm', visit());
      fixture.componentRef.setInput('uiServices', CATALOGUE);
      fixture.componentInstance.dayChanged.subscribe((day) => seen.push(day));
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;

      find(host, 'staff-visit-day-pill')?.click();
      fixture.detectChanges();
      // The grid is the DS month picker's, so the day carries its id.
      find(host, 'ui-month-day-2026-08-30')?.click();
      fixture.detectChanges();

      expect(seen.at(-1)).toBe('2026-08-30');
    });
  });

  /*
   * ── THE DAY PILL'S FORMAT ────────────────────────────────────────────
   *
   * The VM's own `dayLabel` is a literal in this fixture, so `dayLabelFor`
   * — the formatter behind it — was never once executed by this suite. It
   * only runs when the draft's day CHANGES, which is what stepping does.
   */
  describe('the day pill', () => {
    it("names the day the way the toolbar does — the locale's compact date", () => {
      // One pill component, one grammar, both places (owner, 2026-09-09):
      // the compact date exactly as `Intl` renders it — numeric month in
      // Bulgarian, `чт, 27.08`.
      const host = render();
      expect(text(host, 'staff-visit-day-pill')).toContain('ср, 26.08');

      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();

      expect(text(host, 'staff-visit-day-pill')).toContain('чт, 27.08');
    });
  });

  /*
   * ── СТАТУС ───────────────────────────────────────────────────────────
   *
   * One control at the top holds the state AND every way out of it. Before
   * this, `status`/`statusLabel`/`statusTone()` sat on the contract unused
   * while the transitions were split across a prominent CTA and a `⋯` —
   * a seam the state machine does not have.
   */
  /*
   * ── THE HEAD OF THE SHEET ────────────────────────────────────────────
   *
   * NOTHING TO TRACK (owner, 2026-09-09): the status chip and the stamps —
   * «Дойде», «Готово» — are gone. No barber has the time to note who came
   * and when a cut ended, and the frame already shows where the clock is.
   * What the head still says is a DECISION: a request to answer. Nothing
   * else — not the clock, not the kind (both tried and withdrawn the same
   * day).
   */
  describe('the head of the sheet', () => {
    it('tracks nothing: no status, no stamp, no picker on an ordinary visit', () => {
      const host = render();
      expect(find(host, 'staff-visit-state')).toBeNull();
      expect(find(host, 'staff-visit-status')).toBeNull();
      expect(
        host.querySelector('[data-testid^="staff-visit-verb-"]'),
      ).toBeNull();
      expect(
        host.querySelector('[data-testid^="staff-visit-act-"]'),
      ).toBeNull();
      // …nor once the party is in, nor once the time has gone.
      expect(
        find(
          render(
            visit({
              arrivedMinute: minute(590),
              now: nowOn('2026-08-26', 596),
            }),
          ),
          'staff-visit-state',
        ),
      ).toBeNull();
      expect(
        find(
          render(visit({ now: nowOn('2026-08-26', 700) })),
          'staff-visit-state',
        ),
      ).toBeNull();
    });

    it('asks to answer a request, and only a request, at the top', () => {
      const host = render(
        visit({
          bookingStatus: BookingStatus.Pending,
          statusLabel: 'Заявен',
          primaryVerb: {
            rowVerb: BookingStatus.Confirmed,
            label: 'Потвърди',
            destructive: false,
          },
          overflowVerbs: [
            {
              rowVerb: BookingStatus.Cancelled,
              label: 'Откажи',
              destructive: true,
            },
          ],
        }),
      );
      expect(find(host, 'staff-visit-state')?.getAttribute('data-head')).toBe(
        'request',
      );
      expect(find(host, 'staff-visit-state')?.getAttribute('data-tone')).toBe(
        'warning',
      );
      const acted: string[] = [];
      fixture.componentInstance.acted.subscribe((verb) => acted.push(verb));
      click(host, 'staff-visit-confirm');
      expect(acted).toEqual([BookingStatus.Confirmed]);
      // The refusal is an exit, at the foot, with the others.
      expect(
        find(host, 'staff-visit-cancel')?.closest(
          '[data-testid="staff-visit-exits"]',
        ),
      ).not.toBeNull();
    });

    it('says nothing about the clock — not before, not late, not after', () => {
      // The «закъснява · +10 · +15» nudge lasted a day (owner, 2026-09-09:
      // "what sense does this make"). A barber who is late moves the block
      // or types the start; the head does not guess by how much.
      let host: HTMLElement | null = null;
      for (const nowMinute of [590, 606, 650]) {
        host = render(visit({ now: nowOn('2026-08-26', nowMinute) }));
        expect(find(host, 'staff-visit-state')).toBeNull();
      }
      expect(
        host?.querySelector('[data-testid^="staff-visit-late-"]'),
      ).toBeNull();
    });
  });

  /*
   * ── THE EXITS ────────────────────────────────────────────────────────
   *
   * What the sheet can still do that is not an edit, as its LAST group —
   * the way iOS Calendar keeps «Delete Event» last. Named acts, the
   * destructive ones after the rest, never a stamp among them.
   */
  describe('the exits', () => {
    const cancellable = (nowMinute: number) =>
      visit({
        now: nowOn('2026-08-26', nowMinute),
        primaryVerb: {
          rowVerb: ArrivalVerb.Arrived,
          label: 'Дойде',
          destructive: false,
        },
        overflowVerbs: [
          {
            rowVerb: BookingStatus.Completed,
            label: 'Готово',
            destructive: false,
          },
          {
            rowVerb: BookingStatus.NoShow,
            label: 'Не дойде',
            destructive: false,
          },
          {
            rowVerb: BookingStatus.Cancelled,
            label: 'Откажи',
            destructive: true,
          },
        ],
      });
    const ids = (host: HTMLElement) =>
      [
        ...host.querySelectorAll(
          '[data-testid="staff-visit-exits"] [data-testid]',
        ),
      ].map((el) => el.getAttribute('data-testid'));

    it('are the last group: cancel and cancel-and-block, never a stamp', () => {
      const host = render(cancellable(590));
      const exits = find(host, 'staff-visit-exits');
      expect(exits).not.toBeNull();
      expect(exits?.nextElementSibling).toBeNull();
      // Before the start nobody has failed to come; the stamps are not
      // offered at all, whatever the graph allows.
      expect(ids(host)).toEqual([
        'staff-visit-cancel',
        'staff-visit-cancel-block',
      ]);
      expect(text(host, 'staff-visit-cancel')).toContain('Откажи часа');
      // The red is the list row's own role now (client-card-redesign
      // §5.1.5), not a class of this sheet's.
      expect(find(host, 'staff-visit-cancel')?.getAttribute('data-role')).toBe(
        'destructive',
      );
      expect(
        find(host, 'staff-visit-cancel-block')?.getAttribute('data-role'),
      ).toBe('destructive');

      const acted: string[] = [];
      fixture.componentInstance.acted.subscribe((verb) => acted.push(verb));
      const blocked: number[] = [];
      fixture.componentInstance.blockedInstead.subscribe(() => blocked.push(1));
      click(host, 'staff-visit-cancel');
      expect(acted).toEqual([BookingStatus.Cancelled]);
      click(host, 'staff-visit-cancel-block');
      expect(blocked.length).toBe(1);
    });

    it('offers «Не дойде» once the start has passed, first of the three', () => {
      const host = render(cancellable(606));
      expect(ids(host)).toEqual([
        'staff-visit-no-show',
        'staff-visit-cancel',
        'staff-visit-cancel-block',
      ]);
      const acted: string[] = [];
      fixture.componentInstance.acted.subscribe((verb) => acted.push(verb));
      click(host, 'staff-visit-no-show');
      expect(acted).toEqual([BookingStatus.NoShow]);
    });

    it('offers the way back from a no-show at the foot, and the next visit after a finished one', () => {
      const missed = render(
        visit({
          bookingStatus: BookingStatus.NoShow,
          statusLabel: 'Пропуснат',
          primaryVerb: {
            rowVerb: BookingStatus.Confirmed,
            label: 'Върни часа',
            destructive: false,
          },
          overflowVerbs: [],
        }),
      );
      // The correction stays at the foot; the next visit moved to the dock
      // once the visit was gone (owner, 2026-09-11) — one control per act.
      expect(ids(missed)).toEqual(['staff-visit-reinstate']);
      expect(text(missed, 'staff-visit-reinstate')).toContain('Върни часа');
      expect(
        find(missed, 'staff-visit-rebook')?.closest('ui-sheet-action-bar'),
      ).not.toBeNull();
      const acted: string[] = [];
      fixture.componentInstance.acted.subscribe((verb) => acted.push(verb));
      click(missed, 'staff-visit-reinstate');
      expect(acted).toEqual([BookingStatus.Confirmed]);

      const done = render(
        visit({
          bookingStatus: BookingStatus.Completed,
          statusLabel: 'Минал',
          primaryVerb: null,
          overflowVerbs: [],
        }),
      );
      expect(ids(done)).toEqual(['staff-visit-rebook']);
      const rebooked: number[] = [];
      fixture.componentInstance.rebooked.subscribe(() => rebooked.push(1));
      click(done, 'staff-visit-rebook');
      expect(rebooked.length).toBe(1);
      expect(find(done, 'staff-visit-state')).toBeNull();
    });
  });

  /*
   * ── THE DOCK ─────────────────────────────────────────────────────────
   *
   * With every transition in the picker, an overflow has nothing to
   * overflow and a prominent verb would be a second door onto a control the
   * sheet already states at the top. What is left is the one thing a barber
   * does from here that is not an edit.
   */
  it('says, once, which service a rebooking left off (B5)', () => {
    const quiet = render(visit({ appointmentId: null, rowId: '' }));
    expect(find(quiet, 'staff-visit-left-off')).toBeNull();
    const host = render(
      visit({
        appointmentId: null,
        rowId: '',
        leftOffServices: [
          { serviceId: ServiceId.of('gone'), serviceLabel: 'Брада' },
        ],
      }),
    );
    expect(text(host, 'staff-visit-left-off')).toBe(
      'Вече не е в каталога: Брада. Избери друга услуга.',
    );
    expect(find(host, 'staff-visit-left-off')?.getAttribute('role')).toBe(
      'status',
    );
  });

  it('holds typed and dragged lengths to one floor, the one the server admits (BUG-6)', () => {
    render();
    // A typed `0` or `2` is a typo for the floor; the frame's drag stops there.
    expect(frameGrid().uiMinMinutes()).toBe(VisitDraftSystem.typedSpan(0));
    expect(frameGrid().uiMinMinutes()).toBe(VisitDraftSystem.GRAIN_MINUTES);
  });

  describe('the dock', () => {
    /*
     * DEP-21 (pass D): the sheet words the bill in the BILL's currency —
     * the seats' (`VisitEditorVm.currency`) — where it used the constant
     * EUR. Identical for every EUR visit; a non-EUR seat's bill follows it.
     */
    it('words the bill in its own currency — an EUR bill as it always read, a BGN one in leva', () => {
      expect(text(render(), 'staff-visit-total-figure')).toBe('28,00 €');
      const bgn = render(
        visit({
          currency: Currency.BGN,
          legs: visit().legs.map((leg) => ({ ...leg, currency: Currency.BGN })),
        }),
      );
      expect(text(bgn, 'staff-visit-total-figure')).toBe('28,00 лв.');
    });

    it('prints a typed sum’s unit in the bill’s currency, not a fixed word (BUG-8)', () => {
      const bgn = visit({
        tipCents: cents(200),
        currency: Currency.BGN,
        legs: visit().legs.map((leg) => ({ ...leg, currency: Currency.BGN })),
      });
      const unit = (host: HTMLElement) =>
        host.querySelector('.ui-amount-field__unit')?.textContent?.trim();
      const host = render(bgn);
      click(host, 'staff-visit-tip-row');
      click(host, 'staff-visit-tip-tile-other');
      expect(unit(host)).toBe('лв.');
      const eur = render();
      click(eur, 'staff-visit-tip-row');
      click(eur, 'staff-visit-tip-tile-other');
      expect(unit(eur)).toBe('€');
    });

    it('carries no `⋯` and no verb button', () => {
      const host = render(
        visit({
          overflowVerbs: [
            {
              rowVerb: BookingStatus.Cancelled,
              label: 'Откажи',
              destructive: true,
            },
          ],
        }),
      );

      const bar = host.querySelector('ui-sheet-action-bar');
      expect(find(host, 'staff-visit-more')).toBeNull();
      expect(
        bar?.querySelector('[data-testid^="staff-visit-cancel"]'),
      ).toBeNull();
      // The cancel did not vanish — it is an exit, at the foot.
      expect(
        find(host, 'staff-visit-cancel')?.closest(
          '[data-testid="staff-visit-exits"]',
        ),
      ).not.toBeNull();
    });

    /*
     * The dock is the figure, the call and the verb. The call went to the
     * client row on 2026-09-08 and came back the next day (owner: "the
     * most common action you do when you open the appointment") — a dock
     * target is reached without looking, a row target has to be found.
     * The row keeps the number to read; it no longer carries a chip.
     */
    it('carries the call — the most common act — beside the save', () => {
      const host = render();
      const call = find(host, 'staff-visit-call');
      expect(call?.closest('ui-sheet-action-bar')).not.toBeNull();
      expect(call?.getAttribute('href')).toMatch(/^tel:/);
      expect(nameOf(call)).toContain('Мартин Илиев');
      expect(find(host, 'staff-visit-call-user-martin')).toBeNull();
    });

    /*
     * `Затвори` was a discard wearing the word "close" — the sheet's ✕
     * already closes, so the dock held a second dismissal and no way to keep
     * anything. A sheet whose only dock verb throws work away cannot be used
     * to change something.
     */
    it('commits from the dock, rightmost, and never discards', () => {
      const host = render();
      expect(find(host, 'staff-visit-discard')).toBeNull();
      // Absent until there is something to commit.
      expect(find(host, 'staff-visit-save')).toBeNull();

      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();

      const save = find(host, 'staff-visit-save');
      expect(save).not.toBeNull();
      expect(save?.getAttribute('data-button-style')).toBe('borderedProminent');
      expect(save?.hasAttribute('data-primary-action')).toBe(true);
      /*
       * ⚠ NOT full width. A CTA framed to the row eats the bar's leftover width and pushes
       * the call away from it, leaving the two verbs at opposite ends of the
       * row. They hug and travel together on the thumb rail; the auto margin
       * that docks a prominent child moves onto the call in CSS.
       */
      expect(save?.hasAttribute('uiframe')).toBe(false);

      // Last of the controls, with the call immediately before it (back in
      // the dock, owner 2026-09-09) and the total leading — the honesty
      // line is `order: -1` and renders above them all.
      const controls = [
        ...(host.querySelector('ui-sheet-action-bar')?.children ?? []),
      ].filter((el) => !el.classList.contains('staff-visit__honesty'));
      expect(controls.at(-1)).toBe(save);
      expect(controls.at(-2)).toBe(find(host, 'staff-visit-call'));
      expect(controls.at(0)).toBe(find(host, 'staff-visit-total'));
    });

    /*
     * The save publishes the WHOLE draft and does not close the sheet: the
     * write is a round trip that can be refused, and a sheet that dismissed
     * itself on the tap would take the draft with it.
     */
    // The owner, 2026-09-23: the frame's gesture was the sheet's one
    // immediate write, and its toast's undo moved the server while this
    // draft stayed put. A finished drag is a draft edit now.
    it('keeps a finished drag in the draft — no commit until «Запази» carries it', () => {
      const host = render();
      const commits: unknown[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      (
        fixture.componentInstance as unknown as {
          onFrameCommit: (commit: unknown) => void;
        }
      ).onFrameCommit({
        id: 'appt-1',
        editCommand: EditCommand.Move,
        startMinute: 660,
        endMinute: 705,
      });
      fixture.detectChanges();

      expect(commits).toEqual([]);
      expect(fixture.componentInstance.dirty()).toBe(true);

      find(host, 'staff-visit-save')?.click();
      fixture.detectChanges();
      expect(commits).toEqual([
        expect.objectContaining({
          startMinute: 660,
          endMinute: 705,
        }),
      ]);
    });

    it('keeps a new drop on a visit whose previous move was undone before this editor opened', () => {
      const vm = visit();
      fixture.componentRef.setInput('uiReseedMark', {
        appointmentId: vm.appointmentId,
        n: 1,
      });
      fixture.componentRef.setInput('uiDropped', {
        startMinute: trackMinute(660),
        endMinute: trackMinute(705),
      });
      const host = render(vm);
      expect(fixture.componentInstance.dirty()).toBe(true);
      expect(find(host, 'staff-visit-save')).not.toBeNull();
      // A newer Undo while this editor is open still replaces the draft.
      fixture.componentRef.setInput('uiReseedMark', {
        appointmentId: vm.appointmentId,
        n: 2,
      });
      fixture.detectChanges();
      expect(fixture.componentInstance.dirty()).toBe(false);
    });

    // The shell's «Отмени» on a save receipt (2026-09-23): once the server
    // agrees with the snapshot, the whole draft is taken from the row again.
    it('re-seeds the whole draft when the shell bumps the reseed mark', () => {
      const host = render();
      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.dirty()).toBe(true);

      // A mark raised for ANOTHER visit is not this sheet's to answer.
      fixture.componentRef.setInput('uiReseedMark', {
        appointmentId: 'somebody-else',
        n: 1,
      });
      fixture.detectChanges();
      expect(fixture.componentInstance.dirty()).toBe(true);

      fixture.componentRef.setInput('uiReseedMark', {
        appointmentId: fixture.componentInstance.vm().appointmentId,
        n: 2,
      });
      fixture.detectChanges();
      expect(fixture.componentInstance.dirty()).toBe(false);
      expect(find(host, 'staff-visit-save')).toBeNull();
    });

    it('publishes the whole draft, and stays open', () => {
      const host = render();
      const commits: unknown[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));

      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();
      find(host, 'staff-visit-save')?.click();
      fixture.detectChanges();

      expect(commits).toEqual([
        {
          // The fixture's reader said no revision: the save claims nothing.
          revision: null,
          dayKey: '2026-08-27',
          startMinute: 600,
          endMinute: 645,
          locationId: 'loc-center',
          note: null,
          discounts: [],
          vouchers: [],
          tipCents: null,
          // What the note and the tip were drawn from — what the owner
          // measures their writes against (round 5).
          drawn: { note: null, tipCents: null },
          // Each person's number AND mail (OR-26) — none on file here.
          clients: [
            {
              id: 'user-martin',
              label: 'Мартин Илиев',
              phone: '+359 88 123 4567',
              email: null,
            },
          ],
          legs: [
            {
              seatId: 'seat-cut',
              serviceId: 'cut',
              variantId: null,
              durationMinutes: 30,
              // The leg's price as cents beside its currency, and no typed
              // price (the commit is `StaffEditDraft`, pass D §2.12).
              priceCents: 2000,
              currency: Currency.EUR,
              typedPriceCents: null,
              barberId: 'ivan',
              clientId: 'user-martin',
            },
            {
              seatId: 'seat-beard',
              serviceId: 'beard',
              variantId: null,
              durationMinutes: 15,
              priceCents: 800,
              currency: Currency.EUR,
              typedPriceCents: null,
              barberId: 'niko',
              clientId: 'user-martin',
            },
          ],
        },
      ]);
      // Still rendered: the write is a round trip that can be refused, and
      // the owner closes the sheet only once the server has agreed.
      expect(find(host, 'staff-visit-root')).not.toBeNull();
    });

    /*
     * THE REVISION THE DRAFT WAS DRAWN FROM (round 5). The save claims it
     * as `expectedVersion`, so it must be the SEED's, held until the next
     * re-seed: a live row that moved on under the open sheet (somebody
     * else's save) is exactly what the claim exists to catch, and adopting
     * it would claim a screen the barber never saw.
     */
    it('claims the revision it was drawn from, not whatever the row reads now', () => {
      const host = render(visit({ revision: 5 }));
      const commits: { revision?: number | null }[] = [];
      fixture.componentInstance.committed.subscribe((c) =>
        commits.push(c as { revision?: number | null }),
      );

      // A colleague's save arrives under the open sheet: same visit, newer.
      fixture.componentRef.setInput('vm', visit({ revision: 6 }));
      fixture.detectChanges();
      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();
      find(host, 'staff-visit-save')?.click();
      fixture.detectChanges();

      expect(commits.map((commit) => commit.revision)).toEqual([5]);
    });

    /*
     * ⚠ ONE TAP, NOT TWO.
     *
     * `Запази` is rendered by `@if (dirty())` and the fields committed on
     * `change`, which fires on BLUR — so the tap reaching for the button was
     * the tap that CREATED it. The press landed on nothing, the blur made
     * the button appear under the finger, and the release had no element to
     * complete a click on. Committing while typing is what puts the button
     * on screen before the thumb arrives.
     */
    it('exists while the field is still being typed in', () => {
      const host = render();
      expect(find(host, 'staff-visit-save')).toBeNull();

      const field = find(host, 'staff-visit-duration') as HTMLInputElement;
      field.value = '60';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      // No `change`, no blur — and the button is already there.
      expect(find(host, 'staff-visit-save')).not.toBeNull();
    });

    /*
     * The typing arm must not fight the typist: `6` on the way to `60` is
     * not a six-minute visit, and applying it would shrink the frame under
     * the reader between two keystrokes.
     */
    it('ignores a half-typed duration until it is whole', () => {
      const host = render();
      const field = find(host, 'staff-visit-duration') as HTMLInputElement;

      field.value = '6';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(find(host, 'staff-visit-save')).toBeNull();
      // ⚠ And the box still reads what was typed — the write-back that snaps
      // a value belongs to `change`, on blur, not under the cursor.
      expect(field.value).toBe('6');

      field.value = '60';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(find(host, 'staff-visit-save')).not.toBeNull();
      expect(field.value).toBe('60');
    });

    /*
     * ⚠ THE BUTTON MUST GO AWAY. It did not, and the reason was not timing:
     * the sheet and the server encode one visit two ways. A `resize` writes
     * the seat's own duration, so a 30-minute service stretched to 45 comes
     * back AS a 45-minute service while the draft still holds a 30-minute
     * leg under a 45-minute override. Two encodings, never string-equal,
     * `dirty` true forever.
     */
    it('goes away once the appointment says what was saved', () => {
      const host = render();

      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();
      expect(find(host, 'staff-visit-save')).not.toBeNull();

      // The write lands: the owner reports it and pushes the stored visit.
      fixture.componentRef.setInput(
        'vm',
        visit({ dayKey: localDate('2026-08-27') }),
      );
      fixture.componentRef.setInput('uiSavedMark', 1);
      fixture.detectChanges();

      expect(host.hasAttribute('data-dirty')).toBe(false);
      expect(find(host, 'staff-visit-save')).toBeNull();
    });

    /*
     * Adoption waits for the seed to say what was SENT — its start and its
     * end — not merely to share the draft's end. Found 2026-09-23 while
     * exercising the save receipt: +5 on the start and −5 on the span kept
     * the end, the stale seed "agreed", and the sheet snapped back to the
     * pre-save values with «Запази» lit over a visit the server had taken.
     */
    it('does not adopt a stale seed that only shares the end minute', () => {
      const host = render();
      (
        fixture.componentInstance as unknown as {
          onFrameCommit: (commit: unknown) => void;
        }
      ).onFrameCommit({
        id: 'appt',
        editCommand: EditCommand.Move,
        startMinute: 605,
        endMinute: 650,
      });
      fixture.detectChanges();
      const field = find(host, 'staff-visit-duration') as HTMLInputElement;
      field.value = '40';
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(find(host, 'staff-visit-save')).not.toBeNull();
      find(host, 'staff-visit-save')?.click();
      fixture.detectChanges();

      // The owner reports the write before the stored visit has arrived:
      // the seed still reads 10:00–10:45, sharing only the end.
      fixture.componentRef.setInput('uiSavedMark', 1);
      fixture.detectChanges();
      expect(find(host, 'staff-visit-save')).not.toBeNull();
      expect(
        (find(host, 'staff-visit-duration') as HTMLInputElement).value,
      ).toBe('40');

      // The stored visit arrives, saying what was sent.
      fixture.componentRef.setInput(
        'vm',
        visit({ startMinute: trackMinute(605), endMinute: trackMinute(645) }),
      );
      fixture.detectChanges();
      expect(find(host, 'staff-visit-save')).toBeNull();
    });

    /*
     * The team note SAVES now (its own staff-only document beside the
     * appointment, 2026-09-08), so typing one is a change worth the button —
     * and it travels in the commit, trimmed, `null` when cleared.
     */
    it('shows Save while typing and trims the note only on commit', () => {
      const host = render();
      const commits: { note?: string | null }[] = [];
      fixture.componentInstance.committed.subscribe((c) =>
        commits.push(c as { note?: string | null }),
      );

      find(host, 'staff-visit-add-note')?.click();
      fixture.detectChanges();
      const note = find(host, 'staff-visit-note-field') as HTMLTextAreaElement;
      note.value = '  къса ';
      note.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(note.value).toBe('  къса ');
      expect(find(host, 'staff-visit-save')).not.toBeNull();
      note.value += 'отстрани ';
      note.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(find(host, 'staff-visit-save')).not.toBeNull();
      find(host, 'staff-visit-save')?.click();
      expect(commits[0]?.note).toBe('къса отстрани');
    });

    it('keeps the existing note field open when clearing it and saves a deletion', () => {
      const host = render(visit({ teamNote: 'Scissors only' }));
      const note = find(host, 'staff-visit-note-field') as HTMLTextAreaElement;
      const commits: (string | null)[] = [];
      fixture.componentInstance.committed.subscribe((commit) =>
        commits.push(commit.note),
      );
      note.value = '';
      note.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(find(host, 'staff-visit-note-field')).toBe(note);
      find(host, 'staff-visit-save')?.click();
      expect(commits).toEqual([null]);
    });

    it('seeds the note from the team note the sheet was handed', () => {
      const host = render(visit({ teamNote: 'дължи 5 €' }));
      const note = find(host, 'staff-visit-note-field') as HTMLTextAreaElement;
      expect(note?.value).toBe('дължи 5 €');
      // Unchanged, so not dirty.
      expect(find(host, 'staff-visit-save')).toBeNull();
    });

    it('draws no call at all when there is no number', () => {
      const host = render(visit({ phone: null, phoneHref: null }));
      expect(
        host.querySelector('[data-testid^="staff-visit-call"]'),
      ).toBeNull();
    });
  });

  /*
   * ── THE TOTAL IS IN THE DOCK ─────────────────────────────────────────
   *
   * It used to close `ПАРИ` as a semibold row, and it was not a peer of the
   * rows above it: promo and tip are inputs, `В салона` is the output, and
   * the figure sums `УСЛУГИ` as well — a summary that crosses the seam
   * cannot live inside one of the sections that feeds it. In the empty
   * state, which is most states, the money group contributed NOTHING to its
   * own total while rendering the heaviest — and only inert — row in the
   * section.
   */
  describe('the total', () => {
    it('is docked, not a row of the money group', () => {
      const host = render();

      const total = find(host, 'staff-visit-total');
      expect(total).not.toBeNull();
      expect(total?.closest('ui-sheet-action-bar')).not.toBeNull();
      // Label OVER figure — the Apple Pay stack, not a key/value row.
      expect(total?.firstElementChild?.textContent?.trim()).toBe('В салона');
      expect(text(host, 'staff-visit-total-figure')).toBe('28,00 €');

      // THE BILL (owner, 2026-09-16): the discount and the tip, no seat
      // lines — what a seat costs is the ladder's and the dock's business.
      const money = find(host, 'staff-visit-money');
      expect(money).not.toBeNull();
      expect(money?.contains(total as Node)).toBe(false);
      expect(find(host, 'staff-visit-price-seat-cut')).toBeNull();
      expect(find(host, 'staff-visit-price-row-seat-cut')).toBeNull();
      // The tip row is on every saved visit now (owner, 2026-09-10).
      expect(find(host, 'staff-visit-tip')).not.toBeNull();
      expect(find(host, 'staff-visit-payment')).toBeNull();
    });

    /*
     * ── THE TIP ROW (2026-09-15 / 16; a disclosure since 2026-09-17) ──
     * A VALUE row of the money group — «Бакшиш · Без ⌄» — that UNFOLDS its
     * tiles beneath itself (owner: "collapsible … expand the contents it
     * has now"): «Без», the round-ups a hand actually holds, the coins on
     * top, and «Друга сума» as a tile of its own, the sum written large
     * under it. A tile IS the answer: the draft takes it on the tap, the
     * row reads it, the dock's plus rises. The tip DRAFTS and travels with
     * «Запази»; nothing is written on a tap.
     */
    it('reads the tip on a value row that unfolds its tiles in place, drafts on a tile, and folds again', () => {
      const host = render();
      const row = find(host, 'staff-visit-tip');
      expect(row?.tagName).toBe('BUTTON');
      expect(row?.closest('[data-testid="staff-visit-money"]')).not.toBeNull();
      expect(row?.getAttribute('aria-haspopup')).toBeNull();
      expect(row?.getAttribute('aria-expanded')).toBe('false');
      expect(text(host, 'staff-visit-tip')).toMatch(
        /^Бакшиш\s*Оставен от клиента\s*Без$/,
      );
      // The one line of explanation is the row's own, under its name.
      expect(
        find(host, 'staff-visit-tip-description')?.closest(
          '[data-testid="staff-visit-tip"]',
        ),
      ).not.toBeNull();
      expect(text(host, 'staff-visit-tip-value')).toBe('Без');
      // ≙ `DisclosureGroup(isExpanded:content:label:)`: the design
      // system's group draws the row, its name read from its own lines
      // (≙ a label view), and its `aria-controls` names what it unfolds.
      const group = row?.closest('ui-disclosure-group');
      expect(group).not.toBeNull();
      expect(row?.hasAttribute('aria-label')).toBe(false);
      expect(row?.getAttribute('aria-controls')).toBe(
        find(host, 'staff-visit-tip-content')?.id,
      );
      expect(
        row?.querySelector('ui-icon[data-name="field.expand"]'),
      ).not.toBeNull();
      expect(
        row?.querySelector('ui-icon[data-name="nav.disclosure"]'),
      ).toBeNull();
      // Folded: the section is in the segment's tree, inert, and the
      // segment is not open.
      expect(find(host, 'staff-visit-tip-content')?.hasAttribute('inert')).toBe(
        true,
      );
      expect(group?.hasAttribute('data-expanded')).toBe(false);
      expect(find(host, 'staff-visit-dock-tip')).toBeNull();

      // Unfolded: the section under the row, inside the group, on no
      // page and no sheet — the one line of explanation, the bento four
      // across in the card's order, no field until «Друга сума».
      click(host, 'staff-visit-tip');
      expect(row?.getAttribute('aria-expanded')).toBe('true');
      expect(find(host, 'staff-visit-page')).toBeNull();
      expect(
        host.querySelector('ui-modal-sheet, ui-menu[data-open]'),
      ).toBeNull();
      const section = find(host, 'staff-visit-tip-content');
      expect(
        section?.closest('[data-testid="staff-visit-money"]'),
      ).not.toBeNull();
      // Inside the ROW'S OWN segment (owner, 2026-09-17: "the tip body inside
      // the tip row's body"), live now.
      expect(section?.hasAttribute('inert')).toBe(false);
      expect(section?.closest('ui-disclosure-group')).toBe(group);
      expect(group?.hasAttribute('data-expanded')).toBe(true);
      const tiles = find(host, 'staff-visit-tip-tiles');
      const grid = tiles?.querySelector<HTMLElement>('[role="radiogroup"]');
      expect(grid?.style.getPropertyValue('--ui-choice-tiles-columns')).toBe(
        '4',
      );
      const ids = [...(tiles?.querySelectorAll('[role="radio"]') ?? [])].map(
        (node) => node.getAttribute('data-testid'),
      );
      expect(ids).toEqual([
        'staff-visit-tip-tile-200',
        'staff-visit-tip-tile-100',
        'staff-visit-tip-tile-500',
        'staff-visit-tip-tile-1000',
        'staff-visit-tip-tile-none',
        'staff-visit-tip-tile-other',
      ]);
      expect(
        find(host, 'staff-visit-tip-tile-200')?.getAttribute('data-size'),
      ).toBe('large');
      expect(
        find(host, 'staff-visit-tip-tile-other')?.getAttribute('data-size'),
      ).toBe('wide');
      expect(
        find(host, 'staff-visit-tip-tile-none')?.getAttribute('aria-checked'),
      ).toBe('true');
      expect(
        find(host, 'staff-visit-tip-tile-200')?.querySelector(
          '.ui-choice-tile__detail',
        )?.textContent,
      ).toContain('общо 30,00');
      expect(text(host, 'staff-visit-tip-tile-100')).toBe('1,00 €');
      expect(find(host, 'staff-visit-tip-field')).toBeNull();

      // A tile IS the answer: the row reads it at once, the dock's plus
      // rises, the section stays open, and the tip travels with «Запази».
      click(host, 'staff-visit-tip-tile-200');
      expect(
        find(host, 'staff-visit-tip-tile-200')?.getAttribute('aria-checked'),
      ).toBe('true');
      expect(text(host, 'staff-visit-tip-value')).toBe('2,00 €');
      expect(
        find(host, 'staff-visit-tip-value')?.getAttribute(
          'data-foreground-style',
        ),
      ).toBe('success');
      expect(text(host, 'staff-visit-tip')).toMatch(
        /^Бакшиш\s*Оставен от клиента\s*2,00 €$/,
      );
      expect(text(host, 'staff-visit-dock-tip')).toBe('+2,00 € бакшиш');
      expect(
        find(host, 'staff-visit-dock-tip')?.getAttribute(
          'data-foreground-style',
        ),
      ).toBe('success');
      expect(find(host, 'staff-visit-tip-content')?.hasAttribute('inert')).toBe(
        false,
      );
      expect(host.hasAttribute('data-dirty')).toBe(true);
      const commits: unknown[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-save');
      expect(commits[0]).toMatchObject({ tipCents: 200 });

      // «Друга сума» is a NEW choice: the preset is let go, the entry opens
      // on its muted zero, and the plus waits for a sum.
      click(host, 'staff-visit-tip-tile-other');
      expect(
        find(host, 'staff-visit-tip-tile-other')?.getAttribute('aria-checked'),
      ).toBe('true');
      expect(
        find(host, 'staff-visit-tip-tile-200')?.getAttribute('aria-checked'),
      ).toBe('false');
      const entry = find(host, 'staff-visit-tip-entry');
      expect(entry?.tagName.toLowerCase()).toBe('ui-amount-field');
      const field = find(host, 'staff-visit-tip-field') as HTMLInputElement;
      expect(field.getAttribute('placeholder')).toBe('0,00');
      expect(field.getAttribute('inputmode')).toBe('decimal');
      expect(field.value).toBe('');
      expect(text(host, 'staff-visit-tip-value')).toBe('Без');
      expect(find(host, 'staff-visit-dock-tip')).toBeNull();
      // A step of the pair is a coin on top: 0,50 € — read on the row and
      // the dock; the tile keeps its name.
      click(host, 'staff-visit-tip-field-increase');
      expect(text(host, 'staff-visit-tip-tile-other')).toBe('Друга сума');
      expect(text(host, 'staff-visit-tip-value')).toBe('0,50 €');
      expect(text(host, 'staff-visit-dock-tip')).toBe('+0,50 € бакшиш');
      field.value = '5,50';
      field.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(text(host, 'staff-visit-tip-value')).toBe('5,50 €');
      // Return folds the section; the sum stands.
      field.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
      fixture.detectChanges();
      expect(find(host, 'staff-visit-tip-content')?.hasAttribute('inert')).toBe(
        true,
      );
      expect(row?.getAttribute('aria-expanded')).toBe('false');
      expect(text(host, 'staff-visit-tip-value')).toBe('5,50 €');
      expect(text(host, 'staff-visit-dock-tip')).toBe('+5,50 € бакшиш');

      // Unfolded again the custom tile is on with its sum; a step down
      // takes a coin off; «Без» clears — the row reads «Без» — and the
      // section stays until the row folds it.
      click(host, 'staff-visit-tip');
      expect(
        find(host, 'staff-visit-tip-tile-other')?.getAttribute('aria-checked'),
      ).toBe('true');
      expect(
        (find(host, 'staff-visit-tip-field') as HTMLInputElement).value,
      ).toBe('5,50');
      click(host, 'staff-visit-tip-field-decrease');
      expect(text(host, 'staff-visit-tip-value')).toBe('5,00 €');
      click(host, 'staff-visit-tip-tile-none');
      expect(find(host, 'staff-visit-tip-field')).toBeNull();
      expect(text(host, 'staff-visit-tip-value')).toBe('Без');
      expect(find(host, 'staff-visit-dock-tip')).toBeNull();
      expect(find(host, 'staff-visit-tip-content')?.hasAttribute('inert')).toBe(
        false,
      );
      expect(host.hasAttribute('data-dirty')).toBe(false);
      click(host, 'staff-visit-tip');
      expect(find(host, 'staff-visit-tip-content')?.hasAttribute('inert')).toBe(
        true,
      );
      expect(row?.getAttribute('aria-expanded')).toBe('false');
    });

    it('reads a recorded tip back as its amount, and draws the round-ups a hand actually holds', () => {
      // 3,50 € on 28,00 €: the amount on the row, and no preset says it, so
      // «Друга сума» is the tile that is on, its field beneath holding the sum.
      let host = render(visit({ tipLabel: '3,50 €', tipCents: cents(350) }));
      expect(text(host, 'staff-visit-tip-value')).toBe('3,50 €');
      expect(text(host, 'staff-visit-dock-tip')).toBe('+3,50 € бакшиш');
      expect(host.hasAttribute('data-dirty')).toBe(false);
      click(host, 'staff-visit-tip');
      expect(
        [
          ...host.querySelectorAll(
            '[data-testid="staff-visit-tip-tiles"] [aria-checked="true"]',
          ),
        ].map((node) => node.getAttribute('data-testid')),
      ).toEqual(['staff-visit-tip-tile-other']);
      expect(text(host, 'staff-visit-tip-tile-other')).toBe('Друга сума');
      expect(
        (find(host, 'staff-visit-tip-field') as HTMLInputElement).value,
      ).toBe('3,50');
      // Stepping the sum onto a coin's amount does not fold the entry away
      // under the thumb: «Друга сума» stays on, its field reading 5,00,
      // and the 5,00 € coin beside it stays off.
      click(host, 'staff-visit-tip-field-increase');
      click(host, 'staff-visit-tip-field-increase');
      click(host, 'staff-visit-tip-field-increase');
      expect(text(host, 'staff-visit-dock-tip')).toBe('+5,00 € бакшиш');
      expect(
        find(host, 'staff-visit-tip-tile-other')?.getAttribute('aria-checked'),
      ).toBe('true');
      expect(
        find(host, 'staff-visit-tip-tile-500')?.getAttribute('aria-checked'),
      ).toBe('false');
      expect(
        (find(host, 'staff-visit-tip-field') as HTMLInputElement).value,
      ).toBe('5,00');
      // The coin tile itself is the way to say the preset — it folds the entry.
      click(host, 'staff-visit-tip-tile-500');
      expect(
        find(host, 'staff-visit-tip-tile-500')?.getAttribute('aria-checked'),
      ).toBe('true');
      expect(find(host, 'staff-visit-tip-field')).toBeNull();
      expect(text(host, 'staff-visit-tip-value')).toBe('5,00 €');

      // 14,50 €: the two round-ups lead as large tiles — 0,50 € «общо
      // 15,00 €» and 5,50 € «общо 20,00 €» — then «Без» and the coins 1, 2
      // and 5 € fill a row of four, and «Друга сума» takes the last row.
      host = render(
        visit({
          appointmentId: AppointmentId.of('appointment-2'),
          rowId: 'appointment-2#ivan',
          priceLabel: '14,50 €',
          priceCents: cents(1450),
        }),
      );
      if (find(host, 'staff-visit-tip-content')?.hasAttribute('inert'))
        click(host, 'staff-visit-tip');
      const ids = [
        ...host.querySelectorAll(
          '[data-testid="staff-visit-tip-tiles"] [role="radio"]',
        ),
      ].map((node) => node.getAttribute('data-testid'));
      expect(ids).toEqual([
        'staff-visit-tip-tile-50',
        'staff-visit-tip-tile-550',
        'staff-visit-tip-tile-100',
        'staff-visit-tip-tile-200',
        'staff-visit-tip-tile-500',
        'staff-visit-tip-tile-none',
        'staff-visit-tip-tile-other',
      ]);
      expect(
        find(host, 'staff-visit-tip-tile-50')?.querySelector(
          '.ui-choice-tile__label',
        )?.textContent,
      ).toContain('0,50');
      expect(
        find(host, 'staff-visit-tip-tile-50')?.querySelector(
          '.ui-choice-tile__detail',
        )?.textContent,
      ).toContain('общо 15,00');
      expect(text(host, 'staff-visit-tip-tile-550')).toContain('общо 20,00 €');
      expect(
        find(host, 'staff-visit-tip-tile-200')?.querySelector(
          '.ui-choice-tile__detail',
        ),
      ).toBeNull();

      // 45,00 €: the whole-euro round-up is nothing, the 5 is the bill
      // itself, so «до 50,00 €» leads alone; the coins scale with the bill —
      // 1 € falls under the floor, 5 € is the round-up already, so 2, 10
      // and 20 € take the cells beside and beneath it.
      host = render(
        visit({
          appointmentId: AppointmentId.of('appointment-3'),
          rowId: 'appointment-3#ivan',
          priceLabel: '45,00 €',
          priceCents: cents(4500),
        }),
      );
      if (find(host, 'staff-visit-tip-content')?.hasAttribute('inert'))
        click(host, 'staff-visit-tip');
      expect(
        [
          ...host.querySelectorAll(
            '[data-testid="staff-visit-tip-tiles"] [role="radio"]',
          ),
        ].map((node) => node.getAttribute('data-testid')),
      ).toEqual([
        'staff-visit-tip-tile-500',
        'staff-visit-tip-tile-200',
        'staff-visit-tip-tile-1000',
        'staff-visit-tip-tile-2000',
        'staff-visit-tip-tile-none',
        'staff-visit-tip-tile-other',
      ]);
      expect(text(host, 'staff-visit-tip-tile-500')).toContain('общо 50,00 €');
      expect(text(host, 'staff-visit-tip-tile-1000')).toBe('10,00 €');
    });

    /*
     * A COLLEAGUE'S TIP UNDER AN OPEN SHEET (round 5). The tip is recorded
     * beside the visit, not through its revision, so the sheet is the only
     * thing that can keep an old screen from writing over it: an untouched
     * tip follows what is stored, and the commit says what it was drawn
     * from.
     */
    it('follows a tip a colleague records while the barber leaves it alone', () => {
      const host = render();
      const commits: VisitEditorCommit[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));

      fixture.componentRef.setInput(
        'vm',
        visit({ tipLabel: '3,00 €', tipCents: cents(300) }),
      );
      fixture.detectChanges();
      // Shown as it is stored, and nothing for «Запази» to do about it.
      expect(text(host, 'staff-visit-tip-value')).toBe('3,00 €');
      expect(host.hasAttribute('data-dirty')).toBe(false);

      find(host, 'staff-visit-day-next')?.click();
      fixture.detectChanges();
      find(host, 'staff-visit-save')?.click();
      fixture.detectChanges();
      expect(commits[0]).toMatchObject({
        tipCents: 300,
        drawn: { tipCents: 300 },
      });
    });

    it('keeps a tip the barber typed over a colleague’s, and remembers what it drew', () => {
      const host = render();
      const commits: VisitEditorCommit[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-tip');
      click(host, 'staff-visit-tip-tile-200');

      fixture.componentRef.setInput(
        'vm',
        visit({ tipLabel: '3,00 €', tipCents: cents(300) }),
      );
      fixture.detectChanges();
      expect(text(host, 'staff-visit-tip-value')).toBe('2,00 €');

      find(host, 'staff-visit-save')?.click();
      fixture.detectChanges();
      // The owner sees the barber's 2,00 € drawn over «none» — and so that
      // the stored 3,00 € is a colleague's it never showed.
      expect(commits[0]).toMatchObject({
        tipCents: 200,
        drawn: { tipCents: null },
      });
    });

    it('withholds the tip row only from a draft and from a visit that is gone', () => {
      // Tomorrow's booking has the row — it just reads «Без».
      expect(
        find(
          render(
            visit({ dayKey: localDate('2026-08-27'), dayLabel: 'чт, 27.08' }),
          ),
          'staff-visit-tip',
        ),
      ).not.toBeNull();
      // A visit the server has not seen has nothing to attach a tip to.
      expect(
        find(
          render(visit({ appointmentId: null, rowId: 'new-1' })),
          'staff-visit-tip',
        ),
      ).toBeNull();
      // Cancelled: no money group at all.
      expect(
        find(
          render(
            visit({
              bookingStatus: BookingStatus.Cancelled,
              statusLabel: 'Отказан',
            }),
          ),
          'staff-visit-tip',
        ),
      ).toBeNull();
      // A tip already recorded reads back — clearing it is the only way
      // back from a mistyped one. (A new id: the draft is keyed on the
      // visit, and the renders above were all appointment-1.)
      const host = render(
        visit({
          appointmentId: AppointmentId.of('appointment-2'),
          rowId: 'appointment-2#ivan',
          tipLabel: '5,00 €',
          tipCents: cents(500),
        }),
      );
      expect(text(host, 'staff-visit-tip-value')).toBe('5,00 €');
    });

    /*
     * The dock's honesty sentence used to be a second greedy flex child
     * beside the primary, which pushed the CTA off the trailing
     * gutter. It takes a line of its own now — a caption ABOUT the sheet,
     * never a control in it — and only this consumer's bar wraps.
     */
    it('shares the bar with nothing but the save', () => {
      const host = render();

      const bar = host.querySelector<HTMLElement>('ui-sheet-action-bar');
      expect(bar?.classList.contains('staff-visit__dock')).toBe(true);
      // Nothing but controls in the dock: the honesty sentence is gone.
      expect(bar?.querySelector('p')).toBeNull();
    });

    /*
     * NOTHING IS DUE ON A VISIT THAT IS GONE (owner, 2026-09-11). «В салона
     * · 9,00 €» is "to be paid at the shop", untrue of a cancelled visit and
     * not to be struck through either — that is a sale tag's "was" price.
     * The dock carries the sheet's one write, and once there is nothing
     * left to save that is the next visit, on the rail where «Запази»
     * lives, hugging the call. The foot loses its duplicate row.
     */
    it('carries the next visit instead of a bill once the visit is gone', () => {
      const host = render(
        visit({
          bookingStatus: BookingStatus.Cancelled,
          statusLabel: 'Отказан',
          primaryVerb: null,
          overflowVerbs: [],
          resolution: {
            bookingStatus: BookingStatus.Cancelled,
            by: CancelledSide.Shop,
            whenLabel: '11:51',
            detail: null,
          },
        }),
      );
      // No bill, no save; the next visit is prominent and last, with the
      // call immediately before it.
      expect(find(host, 'staff-visit-total')).toBeNull();
      expect(find(host, 'staff-visit-save')).toBeNull();
      const rebook = find(host, 'staff-visit-rebook');
      expect(rebook?.closest('ui-sheet-action-bar')).not.toBeNull();
      expect(rebook?.getAttribute('data-button-style')).toBe(
        'borderedProminent',
      );
      expect(rebook?.hasAttribute('data-primary-action')).toBe(true);
      expect(rebook?.hasAttribute('uiframe')).toBe(false);
      const controls = [
        ...(host.querySelector('ui-sheet-action-bar')?.children ?? []),
      ];
      expect(controls.at(-1)).toBe(rebook);
      expect(controls.at(-2)).toBe(find(host, 'staff-visit-call'));
      // Nothing left at the foot: cancelled has no correction edge.
      expect(find(host, 'staff-visit-exits')).toBeNull();

      const rebooked: number[] = [];
      fixture.componentInstance.rebooked.subscribe(() => rebooked.push(1));
      click(host, 'staff-visit-rebook');
      expect(rebooked.length).toBe(1);

      // A FINISHED visit keeps its bill: money was owed and paid.
      const done = render(
        visit({
          bookingStatus: BookingStatus.Completed,
          statusLabel: 'Минал',
          primaryVerb: null,
          overflowVerbs: [],
        }),
      );
      expect(find(done, 'staff-visit-total')).not.toBeNull();
      expect(
        find(done, 'staff-visit-rebook')?.closest('ui-sheet-action-bar'),
      ).toBeNull();
    });
  });

  /*
   * ── A TYPED DURATION ─────────────────────────────────────────────────
   *
   * The menu offered five rungs around the catalogue span, so anything it
   * had not guessed was unreachable. A field reaches every value — and has
   * to defend the two that are real: the five-minute grain the grid draws
   * on, and the floor below which it will not draw at all.
   */
  /*
   * ── THE DISCOUNT ROWS AND THEIR CARD (2026-09-15; recut 2026-09-16, evening) ──
   * What is on the bill is on the LADDER: one row per line in the money
   * group — the kind's glyph, the name over the code and the rule, what it
   * took off beside the way off, a swipe the fast path — then the ladder's
   * own add row, «＋ Добави отстъпка», which whispers the coupon the client
   * holds and raises a CARD inside the sheet, never a page. The card is for
   * ADDING only: «Вид» pinned under its name, and beneath it what the kind
   * needs — the offers as tickets in the catalogue's order, each in one of
   * three states (on offer, applied with «Премахни» in place, blocked and
   * muted), their RULE as the figure; a code typed or scanned; a percent or
   * a sum on a ruler. The lines ride the draft and travel with «Запази»;
   * the foot of the card and the dock say what is still owed.
   */
  /*
   * ── «САЛОН» — THE SHOP ROW (2026-09-18) ──
   * A value row under the people (owner: "maybe under the client section
   * is best") — «Салон» over the shop's name — that UNFOLDS the tip's way
   * into a toolbar
   * with a VIEW PILL (map | list, icon-only) and, beneath it, the DS map by
   * default or the shops as rows (owner: "a location in the main sheet —
   * like the tip, expandable, reusing our map"; then "map only, and a
   * segmented control for toggling map or list view — a toolbar pill with
   * two icons"). A row or a pin drafts the shop; the row above reads it;
   * «Запази» carries it. One shop: no row at all.
   */
  describe('the shop of the visit', () => {
    const SHOPS: readonly VisitEditorShopOption[] = [
      {
        id: LocationId.of('loc-center'),
        label: 'Креативо · Център',
        address: 'бул. „Цар Симеон Велики“ 120',
        lat: 42.4271,
        lng: 25.6366,
      },
      {
        id: LocationId.of('loc-mladost'),
        label: 'Креативо · Младост',
        address: 'ул. „Армейска“ 14',
        lat: 42.46,
        lng: 25.685,
      },
    ];

    function renderShops(vm: VisitEditorVm = visit()): HTMLElement {
      fixture.componentRef.setInput('uiShops', SHOPS);
      return render(vm);
    }

    it('reads the shop on a value row under the chairs — «Салон» over its name, only the disclosure trailing — folded, with no map yet', () => {
      const host = renderShops();
      const row = find(host, 'staff-visit-shop');
      expect(row?.tagName).toBe('BUTTON');
      expect(row?.getAttribute('aria-expanded')).toBe('false');
      expect(row?.getAttribute('aria-haspopup')).toBeNull();
      // ≙ `DisclosureGroup(isExpanded:content:label:)`: the design
      // system's group, its name read from its own two lines.
      expect(row?.closest('ui-disclosure-group')).not.toBeNull();
      expect(row?.hasAttribute('aria-label')).toBe(false);
      expect(text(host, 'staff-visit-shop')).toMatch(
        /^Салон\s*Креативо · Център$/,
      );
      expect(row?.getAttribute('aria-controls')).toBe(
        find(host, 'staff-visit-shop-content')?.id,
      );
      // The name is the row's own second line (owner: "the location name
      // doesn't make sense trailing — make it the description"), and the
      // trailing rail holds nothing but the chevron.
      const value = find(host, 'staff-visit-shop-value');
      expect(text(host, 'staff-visit-shop-value')).toBe('Креативо · Център');
      expect(value?.closest('ui-stack')).not.toBeNull();
      expect(value?.closest('[uitrailing]')).toBeNull();
      expect(row?.querySelector('[uitrailing] > :not(ui-icon)')).toBeNull();
      expect(find(host, 'staff-visit-shop-address')).toBeNull();
      expect(
        row?.querySelector('ui-icon[data-name="field.expand"]'),
      ).not.toBeNull();
      // UNDER THE PEOPLE (owner, 2026-09-18: "maybe under the client
      // section is best"): after the client and the client's own note,
      // before the team note.
      const group = find(host, 'staff-visit-shop-group');
      expect(group?.previousElementSibling?.getAttribute('data-testid')).toBe(
        'staff-visit-client-note',
      );
      expect(
        group?.nextElementSibling?.contains(find(host, 'staff-visit-add-note')),
      ).toBe(true);
      // Folded: the section is in the segment's tree, inert, and no map
      // has been built for a row nobody opened.
      expect(
        find(host, 'staff-visit-shop-content')?.hasAttribute('inert'),
      ).toBe(true);
      expect(
        row?.closest('ui-disclosure-group')?.hasAttribute('data-expanded'),
      ).toBe(false);
      expect(host.querySelector('ui-map')).toBeNull();
      expect(find(host, 'staff-visit-save')).toBeNull();
    });

    it('unfolds a view pill over the map; the list behind it drafts the shop on a row, the row reads it, «Запази» carries it', () => {
      const host = renderShops();
      const saved: unknown[] = [];
      fixture.componentInstance.committed.subscribe((commit) =>
        saved.push(commit),
      );
      click(host, 'staff-visit-shop');
      const row = find(host, 'staff-visit-shop');
      expect(row?.getAttribute('aria-expanded')).toBe('true');
      expect(find(host, 'staff-visit-page')).toBeNull();
      const section = find(host, 'staff-visit-shop-content');
      expect(section?.hasAttribute('inert')).toBe(false);
      expect(section?.closest('ui-disclosure-group')).toBe(
        row?.closest('ui-disclosure-group'),
      );
      // THE VIEW PILL floats over the views' box — an icon-only capsule
      // segmented control in thick material, map | list, the map by
      // default — and stays put when the view beneath it changes.
      const pill = find(host, 'staff-visit-shop-view');
      expect(pill?.tagName).toBe('UI-SEGMENTED-CONTROL');
      expect(pill?.getAttribute('data-material')).toBe('thick');
      expect(pill?.getAttribute('aria-label')).toBe('Изглед');
      expect(pill?.classList.contains('staff-visit__view-pill')).toBe(true);
      expect(
        pill?.parentElement?.classList.contains('staff-visit__views'),
      ).toBe(true);
      expect(pill?.parentElement?.getAttribute('data-view')).toBe('map');
      expect(pill?.nextElementSibling?.getAttribute('data-testid')).toBe(
        'staff-visit-shop-map',
      );
      const views = [...(pill?.querySelectorAll('[role="radio"]') ?? [])];
      expect(views.map((view) => view.getAttribute('data-testid'))).toEqual([
        'staff-visit-shop-view-map',
        'staff-visit-shop-view-list',
      ]);
      expect(views.map((view) => view.getAttribute('aria-label'))).toEqual([
        'Карта',
        'Списък',
      ]);
      expect(views.every((view) => view.hasAttribute('data-icon-only'))).toBe(
        true,
      );
      expect(
        find(host, 'staff-visit-shop-view-map')?.getAttribute('aria-checked'),
      ).toBe('true');
      // The map mounts on the first unfold, alone under the toolbar, every
      // shop a pin and this one filled; no list yet.
      const box = find(host, 'staff-visit-shop-map');
      expect(box?.hidden).toBe(false);
      expect(box?.querySelector('ui-map')).not.toBeNull();
      expect(find(host, 'staff-visit-shop-list')).toBeNull();
      expect(
        host.querySelector('ui-choice-tiles[data-testid^="staff-visit-shop"]'),
      ).toBeNull();
      const map = fixture.debugElement.query(By.directive(UiMap))
        .componentInstance as UiMap;
      expect(map.uiPins().map((pin) => pin.id)).toEqual([
        'loc-center',
        'loc-mladost',
      ]);
      // Each pin is named by its shop, and its edge chip for what the chip
      // does — it brings the shop into view and picks nothing.
      expect(
        map.uiPins().map((pin) => [pin.label, pin.indicatorLabel]),
      ).toEqual([
        ['Креативо · Център', 'Покажи Креативо · Център на картата'],
        ['Креативо · Младост', 'Покажи Креативо · Младост на картата'],
      ]);
      expect(map.uiSelectedPinId()).toBe('loc-center');
      expect(map.uiSelectedZoom()).toBe(14.5);
      expect(map.uiCooperativeGestures()).toBe(true);
      // The other shop's edge arrow stays on, and the camera keeps the pin
      // and the arrow under the pill's band.
      expect(map.uiOffscreenIndicators()).toBe(true);
      expect(map.uiTopInsetPx()).toBe(52);
      // The place line under the map: the chosen shop's street.
      const place = find(host, 'staff-visit-shop-place');
      expect(place?.hidden).toBe(false);
      expect(text(host, 'staff-visit-shop-place')).toBe(
        'бул. „Цар Симеон Велики“ 120',
      );
      expect(
        place?.querySelector('ui-icon[data-name="location.pin"]'),
      ).not.toBeNull();

      // THE LIST: the shops as rows in the location step's grammar, this
      // one checked; the map stays mounted behind it, hidden.
      click(host, 'staff-visit-shop-view-list');
      expect(
        find(host, 'staff-visit-shop-view-list')?.getAttribute('aria-checked'),
      ).toBe('true');
      expect(pill?.parentElement?.getAttribute('data-view')).toBe('list');
      expect(find(host, 'staff-visit-shop-list')?.parentElement).toBe(
        pill?.parentElement ?? null,
      );
      expect(box?.hidden).toBe(true);
      expect(find(host, 'staff-visit-shop-place')?.hidden).toBe(true);
      expect(box?.querySelector('ui-map')).not.toBeNull();
      const list = find(host, 'staff-visit-shop-list');
      expect(list?.classList.contains('ui-list-group')).toBe(true);
      expect(list?.getAttribute('role')).toBe('radiogroup');
      const rows = [...(list?.querySelectorAll('[role="radio"]') ?? [])];
      expect(rows.map((entry) => entry.getAttribute('data-testid'))).toEqual([
        'staff-visit-shop-loc-center',
        'staff-visit-shop-loc-mladost',
      ]);
      expect(text(host, 'staff-visit-shop-loc-center')).toContain(
        'Креативо · Център',
      );
      expect(text(host, 'staff-visit-shop-loc-center')).toContain(
        'бул. „Цар Симеон Велики“ 120',
      );
      expect(
        find(host, 'staff-visit-shop-loc-center')?.getAttribute('aria-checked'),
      ).toBe('true');
      expect(
        find(host, 'staff-visit-shop-loc-center')?.hasAttribute(
          'data-selected',
        ),
      ).toBe(true);
      expect(
        find(host, 'staff-visit-shop-loc-center')?.querySelector(
          '[uitrailing]',
        ),
      ).not.toBeNull();
      expect(
        find(host, 'staff-visit-shop-loc-mladost')?.querySelector(
          '[uitrailing]',
        ),
      ).toBeNull();

      // A row: the draft takes it, the row above and the map read it, the
      // list stays up, and the dock offers «Запази».
      click(host, 'staff-visit-shop-loc-mladost');
      expect(text(host, 'staff-visit-shop-value')).toBe('Креативо · Младост');
      expect(
        find(host, 'staff-visit-shop-loc-mladost')?.getAttribute(
          'aria-checked',
        ),
      ).toBe('true');
      expect(map.uiSelectedPinId()).toBe('loc-mladost');
      expect(find(host, 'staff-visit-shop-list')).not.toBeNull();
      expect(row?.getAttribute('aria-expanded')).toBe('true');
      expect(find(host, 'staff-visit-save')).not.toBeNull();
      click(host, 'staff-visit-save');
      expect(saved).toHaveLength(1);
      expect((saved[0] as { locationId: string | null }).locationId).toBe(
        'loc-mladost',
      );

      // Back to the map: the same map, the pin moved, the place line the
      // other shop's; the list gone.
      click(host, 'staff-visit-shop-view-map');
      expect(box?.hidden).toBe(false);
      expect(find(host, 'staff-visit-shop-list')).toBeNull();
      expect(find(host, 'staff-visit-shop-place')?.hidden).toBe(false);
      expect(text(host, 'staff-visit-shop-place')).toBe('ул. „Армейска“ 14');

      // Folded on the row's tap; the pick stays.
      click(host, 'staff-visit-shop');
      expect(row?.getAttribute('aria-expanded')).toBe('false');
      expect(
        find(host, 'staff-visit-shop-content')?.hasAttribute('inert'),
      ).toBe(true);
      expect(text(host, 'staff-visit-shop-value')).toBe('Креативо · Младост');
    });

    it('states the shop as a fact on a settled visit, and says nothing where there is one shop', () => {
      const host = renderShops(
        visit({
          bookingStatus: BookingStatus.Cancelled,
          statusLabel: 'Отказан',
          resolution: {
            bookingStatus: BookingStatus.Cancelled,
            by: CancelledSide.Client,
            whenLabel: '11:51',
            detail: null,
          },
          primaryVerb: null,
        }),
      );
      const row = find(host, 'staff-visit-shop');
      expect(row?.tagName).toBe('LI');
      expect(text(host, 'staff-visit-shop-value')).toBe('Креативо · Център');
      expect(
        find(host, 'staff-visit-shop-value')?.closest('ui-stack'),
      ).not.toBeNull();
      expect(find(host, 'staff-visit-shop-address')).toBeNull();
      expect(find(host, 'staff-visit-shop-content')).toBeNull();
      // One shop: nothing to choose, nothing said.
      fixture.componentRef.setInput('uiShops', SHOPS.slice(0, 1));
      fixture.detectChanges();
      expect(find(host, 'staff-visit-shop')).toBeNull();
      expect(find(host, 'staff-visit-shop-group')).toBeNull();
    });
  });

  /*
   * ── THE ORDER REVIEW (2026-09-18) ──
   * The owner asked the designer to challenge the sheet's order from the
   * barber's side. The ladder stood; four things moved or grew: the bar
   * names the person, the client's own note sits under the client, the
   * bill sits directly above the exits, and the dock answers instead of
   * vanishing. Empty groups are never drawn; a client without a number
   * says so; a new visit quotes its catalogue sum.
   */
  describe('the order review', () => {
    function mount(vm: VisitEditorVm): {
      fixture: ComponentFixture<StaffVisitEditor>;
      host: HTMLElement;
    } {
      const other = TestBed.createComponent(StaffVisitEditor);
      other.componentRef.setInput('uiMayEdit', true);
      other.componentRef.setInput('uiMayEditWhole', true);
      other.componentRef.setInput('uiMayCancel', true);
      other.componentRef.setInput('uiMayCancelWhole', true);
      other.componentRef.setInput('vm', vm);
      other.componentRef.setInput('uiServices', CATALOGUE);
      other.detectChanges();
      return { fixture: other, host: other.nativeElement as HTMLElement };
    }

    it("names the seat's person in the bar — «+1» for a second, the walk-in when nobody is seated, «Нов час» while new, the page's own name on a push", () => {
      const host = render();
      expect(fixture.componentInstance.sheetTitle()).toBe('Мартин Илиев');
      click(host, 'staff-visit-add-service');
      expect(fixture.componentInstance.sheetTitle()).toBe(
        fixture.componentInstance.pageTitle(),
      );
      expect(fixture.componentInstance.pageTitle()).not.toBeNull();
      const party = mount(
        visit({
          people: [
            {
              id: draftPersonKey('user-martin'),
              label: 'Мартин Илиев',
              phone: '+359 88 1',
              phoneHref: 'tel:+359881',
              meta: null,
              email: null,
            },
            {
              id: draftPersonKey('guest-1'),
              label: 'Иван',
              phone: null,
              phoneHref: null,
              meta: null,
              email: null,
            },
          ],
        }),
      );
      expect(party.fixture.componentInstance.sheetTitle()).toBe(
        'Мартин Илиев +1',
      );
      const walkIn = mount(
        visit({
          clientLabel: '',
          clientUserId: null,
          phone: null,
          phoneHref: null,
        }),
      );
      expect(walkIn.fixture.componentInstance.sheetTitle()).toBe(
        'Случаен клиент',
      );
      const fresh = mount(
        visit({
          appointmentId: null,
          rowId: 'new-1',
          bookingStatus: null,
          primaryVerb: null,
        }),
      );
      expect(fresh.fixture.componentInstance.sheetTitle()).toBe('Нов час');
    });

    it('says «Няма номер» on a client row without a phone, muted, and nothing extra when there is one', () => {
      const host = render(
        visit({ phone: null, phoneHref: null, clientMeta: null }),
      );
      expect(text(host, 'staff-visit-client-no-phone-user-martin')).toBe(
        'Няма номер',
      );
      const other = mount(visit());
      expect(
        other.host.querySelector(
          '[data-testid="staff-visit-client-no-phone-user-martin"]',
        ),
      ).toBeNull();
    });

    it("reads the client's own note under the client, and the bill directly above the exits, after the photos", () => {
      const host = render(
        visit({
          overflowVerbs: [
            {
              rowVerb: BookingStatus.Cancelled,
              label: 'Откажи часа',
              destructive: true,
            },
          ],
        }),
      );
      const quote = find(host, 'staff-visit-client-note');
      expect(
        quote?.previousElementSibling?.classList.contains(
          'staff-visit__group--clients',
        ),
      ).toBe(true);
      const money = find(host, 'staff-visit-money');
      expect(money?.nextElementSibling?.getAttribute('data-testid')).toBe(
        'staff-visit-exits',
      );
      expect(money?.previousElementSibling?.getAttribute('data-testid')).toBe(
        'staff-visit-photos',
      );
      // The team note is its own group, before the photos, after the quote.
      const addNote = find(host, 'staff-visit-add-note');
      expect(
        addNote?.closest('ul')?.nextElementSibling?.getAttribute('data-testid'),
      ).toBe('staff-visit-photos');
    });

    it('offers «Избери услуга» in the dock the moment a party client has no service, and opens the catalogue for that person', () => {
      const host = render(
        visit({
          people: [
            {
              id: draftPersonKey('user-martin'),
              label: 'Мартин Илиев',
              phone: '+359 88 1',
              phoneHref: 'tel:+359881',
              meta: null,
              email: null,
            },
            {
              id: draftPersonKey('guest-1'),
              label: 'Иван',
              phone: null,
              phoneHref: null,
              meta: null,
              email: null,
            },
          ],
          legs: [
            {
              seatId: SeatId.of('seat-cut'),
              serviceId: ServiceId.of('cut'),
              variantId: null,
              serviceLabel: 'Класическо подстригване',
              durationMinutes: mins(30),
              priceLabel: '20,00 €',
              priceCents: cents(2000),
              currency: Currency.EUR,
              barberId: BarberId.of('ivan'),
              barberName: 'Иван',
              barberTone: 0,
              overridden: false,
              clientId: draftPersonKey('user-martin'),
            },
          ],
        }),
      );
      // Clean, yet Иван has no service: the slot says so at once (owner,
      // 2026-09-24) — dirty or not, and no footnote up the ladder.
      expect(find(host, 'staff-visit-save')).toBeNull();
      expect(find(host, 'staff-visit-needs-service')).toBeNull();
      const choose = find(host, 'staff-visit-choose-service');
      expect(choose?.closest('ui-sheet-action-bar')).not.toBeNull();
      expect(choose?.hasAttribute('disabled')).toBe(false);
      // Not the save, so not its prominence: the bar's glass (R13).
      expect(choose?.getAttribute('data-button-style')).toBe('glass');
      expect(text(host, 'staff-visit-choose-service')).toBe('Избери услуга');

      // The catalogue opens FOR Иван, and its picks seat for him.
      click(host, 'staff-visit-choose-service');
      expect(
        find(host, 'staff-visit-page')?.getAttribute('data-visit-page'),
      ).toBe('service');
      // A large title, so straight under the bar («Large titles»).
      expect(
        find(host, 'staff-visit-page')?.hasAttribute('data-title-in-bar'),
      ).toBe(false);
      expect(servedFor(host)).toBe('Иван');
      click(host, 'staff-visit-service-fade');
      click(host, 'staff-visit-service-apply');
      expect(find(host, 'staff-visit-page')).toBeNull();
      expect(find(host, 'staff-visit-choose-service')).toBeNull();
      expect(find(host, 'staff-visit-save')).not.toBeNull();
      const commits: { legs: { serviceId: string; clientId: string }[] }[] = [];
      fixture.componentInstance.committed.subscribe((c) =>
        commits.push(c as unknown as (typeof commits)[number]),
      );
      click(host, 'staff-visit-save');
      expect(
        commits[0]?.legs.map((leg) => [leg.serviceId, leg.clientId]),
      ).toEqual([
        ['cut', 'user-martin'],
        ['fade', 'guest-1'],
      ]);
    });

    it("shows the person's number and no last-visit badge on the sheet", () => {
      // The search needs «посл. …» to tell two people apart; once chosen,
      // the row is a fact about THIS visit (owner, 2026-09-24).
      const host = render(
        visit({
          people: [
            {
              id: draftPersonKey('user-martin'),
              label: 'Мартин Илиев',
              phone: '+359 88 1',
              phoneHref: 'tel:+359881',
              meta: 'посл. 3 авг',
              email: null,
            },
          ],
        }),
      );
      const row = host.querySelector(
        '[data-testid^="staff-visit-client-row-"]',
      );
      expect(row?.textContent).toContain('+359 88 1');
      expect(row?.textContent).not.toContain('посл.');
      expect(row?.querySelector('.ui-badge')).toBeNull();

      // The person's page keeps that line under the name — and not the
      // number, which its call row already prints (2026-09-24).
      (row as HTMLElement).click();
      fixture.detectChanges();
      const title = host.querySelector('#staff-visit-page-title');
      expect(title?.closest('ui-sheet-headline')).not.toBeNull();
      expect(text(host, 'staff-visit-client-meta')).toBe('посл. 3 авг');
      expect(text(host, 'staff-visit-client-call')).toContain('+359 88 1');
    });

    it("quotes a new visit's catalogue sum in the dock, «По каталог», and draws no bill group and no photos for it", () => {
      const host = render(
        visit({
          appointmentId: null,
          rowId: 'new-1',
          bookingStatus: null,
          primaryVerb: null,
          priceLabel: null,
          priceCents: null,
        }),
      );
      const total = find(host, 'staff-visit-total');
      expect(total?.firstElementChild?.textContent?.trim()).toBe('По каталог');
      expect(text(host, 'staff-visit-total-figure')).toBe('28,00 €');
      expect(find(host, 'staff-visit-money')).toBeNull();
      expect(find(host, 'staff-visit-photos')).toBeNull();
    });

    it('draws no hollow note or photo group on a settled visit that has neither', () => {
      const host = render(
        visit({
          bookingStatus: BookingStatus.Cancelled,
          statusLabel: 'Отказан',
          resolution: {
            bookingStatus: BookingStatus.Cancelled,
            by: CancelledSide.Client,
            whenLabel: '11:51',
            detail: null,
          },
          primaryVerb: null,
        }),
      );
      expect(find(host, 'staff-visit-add-note')).toBeNull();
      expect(find(host, 'staff-visit-note-field')).toBeNull();
      expect(find(host, 'staff-visit-photos')).toBeNull();
      expect(find(host, 'staff-visit-money')).toBeNull();
    });
  });

  /*
   * ── THE ADD-CLIENT PAGE (redesigned 2026-09-18) ──
   * One question — who is coming — in three states of the search: the
   * owner's SECTIONS before anything is typed (or a hint), the results
   * while typing, and a CREATE row first that reads what was typed. The
   * picked people ride as chips under the search; the dock counts them and
   * keeps ✓ as the way back.
   */
  describe('the add-client page', () => {
    const SECTIONS: readonly VisitEditorClientSection[] = [
      {
        id: 'frequent',
        title: 'Чести',
        clients: [
          {
            id: draftPersonKey('user-petar'),
            label: 'Петър Ганев',
            phone: '+359 88 2',
            phoneHref: 'tel:+359882',
            meta: '11 посещения',
            email: null,
          },
        ],
      },
      {
        id: 'recent',
        title: 'Скорошни',
        clients: [
          {
            id: draftPersonKey('user-martin'),
            label: 'Мартин Илиев',
            phone: '+359 88 1',
            phoneHref: 'tel:+359881',
            meta: 'посл. 3 авг',
            email: null,
          },
          {
            id: draftPersonKey('user-anna'),
            label: 'Анна Костова',
            phone: null,
            phoneHref: null,
            meta: null,
            email: null,
          },
        ],
      },
    ];

    it("offers the sections before a search, «Нов клиент» in the dock, the visit's own person in «На посещението» and not a suggestion", () => {
      fixture.componentRef.setInput('uiClientSections', SECTIONS);
      const host = render();
      click(host, 'staff-visit-add-client');
      // «Нов клиент» is the dock's (owner, 2026-09-22), beside the ✓ — no
      // row for it ahead of the sections.
      expect(find(host, 'staff-visit-new-client')).toBeNull();
      const dockAdd = find(host, 'staff-visit-new-client-dock');
      expect(dockAdd?.closest('ui-sheet-action-bar')).not.toBeNull();
      expect(nameOf(dockAdd)).toBe('Нов клиент');
      expect(find(host, 'staff-visit-page-done')).not.toBeNull();
      // The sections, in the owner's order, each under its footnote.
      const frequent = find(host, 'staff-visit-clients-frequent');
      expect(frequent?.firstElementChild?.textContent?.trim()).toBe('Чести');
      expect(
        frequent?.querySelector(
          '[data-testid="staff-visit-client-user-petar"]',
        ),
      ).not.toBeNull();
      // The owner's own word rides the row's trailing edge (2026-11-06).
      expect(text(host, 'staff-visit-client-detail-user-petar')).toBe(
        '11 посещения',
      );
      // The search is the dock's, as on the service page; no count there.
      expect(
        find(host, 'staff-visit-client-query')?.closest('ui-sheet-action-bar'),
      ).not.toBeNull();
      expect(find(host, 'staff-visit-clients-count')).toBeNull();
      const recent = find(host, 'staff-visit-clients-recent');
      // Мартин is on the visit already: a selected row of «На посещението»,
      // the group under the field, and NOT a row in «Скорошни» — a person
      // already on the visit is no suggestion (owner, 2026-09-22: no
      // repetition of the picked).
      expect(find(host, 'staff-visit-client-user-martin')).toBeNull();
      expect(recent?.querySelectorAll('[role="checkbox"]').length).toBe(1);
      const picked = find(host, 'staff-visit-picked');
      expect(picked?.firstElementChild?.textContent?.trim()).toBe(
        'На посещението',
      );
      expect(
        find(host, 'staff-visit-picked-user-martin')?.getAttribute(
          'aria-checked',
        ),
      ).toBe('true');
      expect(
        find(host, 'staff-visit-picked-user-martin')
          ?.querySelector('.ui-avatar__fallback')
          ?.textContent?.trim(),
      ).toBe('МИ');
      // The rows stand in their group (their template declares it): the
      // segment's fill, not the page's content (2026-12-16).
      expect(
        find(host, 'staff-visit-picked-user-martin')?.getAttribute(
          'data-row-background',
        ),
      ).toBe('segment');
      expect(
        recent
          ?.querySelector('[role="checkbox"]')
          ?.getAttribute('data-row-background'),
      ).toBe('segment');
      expect(
        host.querySelectorAll('[data-testid^="staff-visit-picked-"]').length,
      ).toBe(1);
      expect(find(host, 'staff-visit-search-hint')).toBeNull();
      // No «Няма съвпадение» for a search nobody ran.
      expect(host.textContent).not.toContain('Няма съвпадение');
    });

    it('shows a quiet hint with nothing to suggest, and never a dead end while typing: the create row reads the query', () => {
      const host = render();
      click(host, 'staff-visit-add-client');
      expect(find(host, 'staff-visit-search-hint')).not.toBeNull();
      expect(text(host, 'staff-visit-search-hint')).toContain(
        'Търси по име или телефон',
      );
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      query.value = 'Мария';
      query.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(find(host, 'staff-visit-search-hint')).toBeNull();
      // The create row says what it will assign: the name, with its glyph.
      expect(text(host, 'staff-visit-new-client-name')).toBe('Мария');
      expect(
        find(host, 'staff-visit-new-client')?.getAttribute('aria-label'),
      ).toBe('Нов клиент: Мария');
      expect(find(host, 'staff-visit-new-client-phone')).toBeNull();
      expect(host.textContent).not.toContain('Няма съвпадение');
      click(host, 'staff-visit-new-client');
      expect(find(host, 'staff-visit-page')?.dataset['visitPage']).toBe(
        'clientNew',
      );
      expect(
        (find(host, 'staff-visit-new-name') as HTMLInputElement).value,
      ).toBe('Мария');
    });

    it('moves a person from a section up into «На посещението», and a tap there puts them back', () => {
      fixture.componentRef.setInput('uiClientSections', SECTIONS);
      const host = render();
      click(host, 'staff-visit-add-client');
      click(host, 'staff-visit-client-user-petar');
      // Picked: a row of the group now, no longer a suggestion; the count follows.
      expect(find(host, 'staff-visit-client-user-petar')).toBeNull();
      expect(
        find(host, 'staff-visit-picked-user-petar')?.getAttribute(
          'aria-checked',
        ),
      ).toBe('true');
      expect(
        host.querySelectorAll('[data-testid^="staff-visit-picked-"]').length,
      ).toBe(2);
      click(host, 'staff-visit-picked-user-petar');
      expect(find(host, 'staff-visit-picked-user-petar')).toBeNull();
      expect(
        find(host, 'staff-visit-client-user-petar')?.getAttribute(
          'aria-checked',
        ),
      ).toBe('false');
      expect(
        host.querySelectorAll('[data-testid^="staff-visit-picked-"]').length,
      ).toBe(1);
    });

    it("shows a person's own portrait when they have one, and reads a typed number as the new client's", () => {
      fixture.componentRef.setInput('uiClientSections', [
        {
          id: 'recent',
          title: 'Скорошни',
          clients: [
            {
              id: 'user-anna',
              label: 'Анна Костова',
              phone: '+359 88 5',
              phoneHref: 'tel:+359885',
              meta: null,
              avatarSrc: '/avatars/anna.jpg',
            },
            {
              id: 'user-petar',
              label: 'Петър Ганев',
              phone: null,
              phoneHref: null,
              meta: null,
            },
          ],
        },
      ]);
      const host = render();
      click(host, 'staff-visit-add-client');
      expect(
        find(host, 'staff-visit-client-user-anna')
          ?.querySelector('ui-avatar img')
          ?.getAttribute('src'),
      ).toBe('/avatars/anna.jpg');
      expect(
        find(host, 'staff-visit-client-user-petar')?.querySelector(
          'ui-avatar img',
        ),
      ).toBeNull();
      expect(
        find(host, 'staff-visit-client-user-petar')
          ?.querySelector('.ui-avatar__fallback')
          ?.textContent?.trim(),
      ).toBe('ПГ');
      // Picked, a person keeps their face in «На посещението» (owner,
      // 2026-09-22); one without a portrait wears their monogram there too.
      click(host, 'staff-visit-client-user-anna');
      expect(
        find(host, 'staff-visit-picked-user-anna')
          ?.querySelector('ui-avatar img')
          ?.getAttribute('src'),
      ).toBe('/avatars/anna.jpg');
      click(host, 'staff-visit-client-user-petar');
      expect(
        find(host, 'staff-visit-picked-user-petar')
          ?.querySelector('.ui-avatar__fallback')
          ?.textContent?.trim(),
      ).toBe('ПГ');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      query.value = '0887654321';
      query.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      // A number, read as one and printed the profile's way once whole.
      expect(text(host, 'staff-visit-new-client-phone')).toBe(
        '+359 88 765 4321',
      );
      expect(find(host, 'staff-visit-new-client-name')).toBeNull();
      expect(
        find(host, 'staff-visit-client-query-glyph')?.getAttribute('data-kind'),
      ).toBe('phone');
      click(host, 'staff-visit-new-client');
      expect(find(host, 'staff-visit-page')?.dataset['visitPage']).toBe(
        'clientNew',
      );
      expect(
        (find(host, 'staff-visit-new-name') as HTMLInputElement).value,
      ).toBe('');
    });

    it('matches a number typed the way it is dialled against the stored international form', () => {
      // `user-marto`, not the visit's own `user-martin`: a person already on
      // the visit is answered by his own group, never by the results.
      fixture.componentRef.setInput('uiClients', [
        {
          id: 'user-marto',
          label: 'Мартин Илиев',
          phone: '+359 88 765 4321',
          phoneHref: 'tel:+359887654321',
          meta: null,
        },
        {
          id: 'user-anna',
          label: 'Анна Костова',
          phone: '+359 88 500 0000',
          phoneHref: 'tel:+359885000000',
          meta: null,
        },
      ]);
      const host = render();
      click(host, 'staff-visit-add-client');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      for (const [typed, expected] of [
        ['088 765', ['user-marto']],
        ['0887654321', ['user-marto']],
        ['+359 88 765', ['user-marto']],
        ['885', ['user-anna']],
      ] as const) {
        query.value = typed;
        query.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        const ids = [
          ...host.querySelectorAll(
            '[data-testid="staff-visit-client-results"] [role="checkbox"]',
          ),
        ].map((row) =>
          row.getAttribute('data-testid')?.replace('staff-visit-client-', ''),
        );
        expect(ids, typed).toEqual(expected);
      }
    });

    it("opens the form on the shop's own country every time — a pick made for one person is not the next one's", () => {
      const host = render();
      click(host, 'staff-visit-add-client');
      click(host, 'staff-visit-new-client-dock');
      const editor = fixture.componentInstance as unknown as {
        newClientCountry: { (): string | undefined; set(value: string): void };
        pop(): void;
      };
      expect(editor.newClientCountry()).toBe('BG');
      editor.newClientCountry.set('AZ');
      editor.pop();
      fixture.detectChanges();
      click(host, 'staff-visit-new-client-dock');
      expect(editor.newClientCountry()).toBe('BG');
    });

    it('finds every part of a pasted line and opens the form with all three in place', () => {
      const host = render();
      click(host, 'staff-visit-add-client');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      query.value = 'Мария Иванова 088 765 4321 <maria@mail.bg>';
      query.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(
        find(host, 'staff-visit-client-query-glyph')?.getAttribute('data-kind'),
      ).toBe('email');
      expect(text(host, 'staff-visit-new-client-name')).toBe('Мария Иванова');
      expect(text(host, 'staff-visit-new-client-phone')).toBe(
        '+359 88 765 4321',
      );
      expect(text(host, 'staff-visit-new-client-email')).toBe('maria@mail.bg');
      click(host, 'staff-visit-new-client');
      expect(
        (find(host, 'staff-visit-new-name') as HTMLInputElement).value,
      ).toBe('Мария Иванова');
      expect(
        (find(host, 'staff-visit-new-email') as HTMLInputElement).value,
      ).toBe('maria@mail.bg');
    });

    /*
     * WHAT THE BARBER TYPED REACHES THE SAVE (OR-26): «Нов клиент» on a
     * saved visit seats the person with their number AND their mail, and
     * «Запази» publishes both — what the plan turns into the guest's
     * contact and the server into the walk-in's record. They vanished
     * before: the mail rode only as the person's line.
     */
    it('keeps the number and the mail of a new client through a save of a saved visit', () => {
      const host = render();
      const commits: VisitEditorCommit[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-add-client');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      query.value = 'Иван Тодоров 0888 123 123 ivan@mail.bg';
      query.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      click(host, 'staff-visit-new-client-dock');
      expect(
        (find(host, 'staff-visit-new-email') as HTMLInputElement).value,
      ).toBe('ivan@mail.bg');
      click(host, 'staff-visit-new-client-save');
      // The catalogue opens for the newcomer: one service, and the save.
      expect(servedFor(host)).toBe('Иван Тодоров');
      click(host, 'staff-visit-service-fade');
      click(host, 'staff-visit-service-apply');
      click(host, 'staff-visit-save');
      expect(commits).toHaveLength(1);
      expect(commits[0]?.clients).toEqual([
        {
          id: 'user-martin',
          label: 'Мартин Илиев',
          phone: '+359 88 123 4567',
          email: null,
        },
        {
          id: expect.stringMatching(/^guest-[0-9a-z]+-\d+$/),
          label: 'Иван Тодоров',
          phone: '+359888123123',
          email: 'ivan@mail.bg',
        },
      ]);
    });

    it('holds the ✓ while the mail is not one, rings the field once it is left, and takes it canonical', () => {
      const host = render();
      const commits: VisitEditorCommit[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-add-client');
      click(host, 'staff-visit-new-client-dock');
      const name = find(host, 'staff-visit-new-name') as HTMLInputElement;
      name.value = 'Иван Тодоров';
      name.dispatchEvent(new Event('input'));
      const mail = find(host, 'staff-visit-new-email') as HTMLInputElement;
      const typeMail = (value: string) => {
        mail.value = value;
        mail.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      const save = () =>
        find(host, 'staff-visit-new-client-save') as HTMLButtonElement;
      // Half a mail: the ✓ waits, and the field stays quiet while typed.
      typeMail('ivan@');
      expect(save().disabled).toBe(true);
      expect(mail.hasAttribute('data-invalid')).toBe(false);
      // Left as it is, the field says so.
      mail.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(mail.getAttribute('aria-invalid')).toBe('true');
      // Emptied, nothing is owed: a mail is welcome, never required.
      typeMail('');
      expect(save().disabled).toBe(false);
      expect(mail.hasAttribute('data-invalid')).toBe(false);
      // A whole mail, typed loosely, rides the save in its canonical form.
      typeMail('  Ivan@Mail.BG ');
      expect(save().disabled).toBe(false);
      click(host, 'staff-visit-new-client-save');
      click(host, 'staff-visit-service-fade');
      click(host, 'staff-visit-service-apply');
      click(host, 'staff-visit-save');
      expect(commits[0]?.clients.at(-1)).toMatchObject({
        label: 'Иван Тодоров',
        phone: null,
        email: 'ivan@mail.bg',
      });
    });

    it('ranks and marks the hits; the create row leads every search, yielding only to an exact match', () => {
      fixture.componentRef.setInput('uiClients', [
        {
          id: 'user-maria',
          label: 'Мария Мартинова',
          phone: null,
          phoneHref: null,
          meta: null,
        },
        {
          id: 'user-marto',
          label: 'Мартин Илиев',
          phone: '+359 88 765 4321',
          phoneHref: 'tel:+359887654321',
          meta: 'martin@test.local',
          email: 'martin@test.local',
        },
      ]);
      const host = render();
      click(host, 'staff-visit-add-client');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      const type = (value: string) => {
        query.value = value;
        query.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      // The create row stands in a group of its own (owner, 2026-09-22),
      // before or after the people's — read both in document order.
      const order = () =>
        [
          ...host.querySelectorAll(
            '[data-testid="staff-visit-create-group"] > li > [data-testid], [data-testid="staff-visit-client-results"] > li > [data-testid]',
          ),
        ].map((row) => row.getAttribute('data-testid'));
      expect(find(host, 'staff-visit-create-group')).toBeNull();
      // Nothing typed, and this owner hands the page people already (the
      // party fixtures do): they list; «Нов клиент» is the dock's.
      expect(order()).toEqual([
        'staff-visit-client-user-maria',
        'staff-visit-client-user-marto',
      ]);
      // A name: the create row FIRST — always visible while a search is on
      // (owner, 2026-09-22) — then first-name matches, the typed run heavy.
      type('март');
      expect(order()).toEqual([
        'staff-visit-new-client',
        'staff-visit-client-user-marto',
        'staff-visit-client-user-maria',
      ]);
      const hits = [
        ...(find(host, 'staff-visit-client-user-marto')?.querySelectorAll(
          'mark',
        ) ?? []),
      ].map((node) => node.textContent);
      expect(hits).toEqual(['Март']);
      // Nobody matches: the row IS the answer — never a dead end.
      type('Никол');
      expect(order()).toEqual(['staff-visit-new-client']);
      // A whole number that is already somebody's: they lead, badged, and
      // the row steps behind them — still there, a parent and a child can
      // share a phone.
      type('0887654321');
      expect(order()).toEqual([
        'staff-visit-client-user-marto',
        'staff-visit-new-client',
      ]);
      expect(text(host, 'staff-visit-client-exact-user-marto')).toBe(
        'Вече е клиент',
      );
      expect(
        [
          ...(find(host, 'staff-visit-client-user-marto')?.querySelectorAll(
            'mark',
          ) ?? []),
        ].map((node) => node.textContent),
      ).toEqual(['359 88 765 4321']);
      // ONE CONTACT ON ITS OWN GLYPH-LED LINE (2026-11-06) — the one the
      // typing matched, never one dotted string.
      const lines = () =>
        [
          ...(find(host, 'staff-visit-client-user-marto')?.querySelectorAll(
            '.staff-event-head__line',
          ) ?? []),
        ].map((line) => ({
          icon: line.querySelector('ui-icon')?.getAttribute('data-name'),
          text: line
            .querySelector('.staff-event-head__text')
            ?.textContent?.trim(),
        }));
      expect(lines()).toEqual([
        { icon: 'contact.phone', text: '+359 88 765 4321' },
      ]);
      // A mail found by its own letters is marked on ITS line.
      type('martin@te');
      expect(
        [
          ...(find(host, 'staff-visit-client-user-marto')?.querySelectorAll(
            'mark',
          ) ?? []),
        ].map((node) => node.textContent),
      ).toEqual(['martin@te']);
    });

    /*
     * A WALK-IN'S RECORD IN THE SEARCH (OR-26): the desk typed a number once
     * and the server kept it — the next visit finds the person again by it,
     * ranked with everyone else, the row saying «Без профил» in ink on its
     * own glyph-led line. The exact-match guard holds for them too.
     */
    it('says «Без профил» on a walk-in record the search found, ranks it with everyone, and keeps the exact-match guard', () => {
      fixture.componentRef.setInput('uiClients', [
        {
          id: draftPersonKey('guest-cus_walkin'),
          label: 'Иван Тодоров',
          phone: '+359 88 812 3123',
          phoneHref: '+359888123123',
          meta: 'ivan@mail.bg',
          email: 'ivan@mail.bg',
          noAccount: true,
        },
        {
          id: draftPersonKey('user-ivo'),
          label: 'Иво Иванов',
          phone: null,
          phoneHref: null,
          meta: null,
          email: null,
        },
      ]);
      const host = render();
      click(host, 'staff-visit-add-client');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      const type = (value: string) => {
        query.value = value;
        query.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      const lines = (rowId: string) =>
        [
          ...(find(host, rowId)?.querySelectorAll('.staff-event-head__line') ??
            []),
        ].map((line) => ({
          icon: line.querySelector('ui-icon')?.getAttribute('data-name'),
          text: line
            .querySelector('.staff-event-head__text')
            ?.textContent?.trim(),
        }));
      type('Ив');
      const ids = () =>
        [
          ...host.querySelectorAll(
            '[data-testid="staff-visit-client-results"] [role="checkbox"]',
          ),
        ].map((row) =>
          row.getAttribute('data-testid')?.replace('staff-visit-client-', ''),
        );
      expect([...ids()].sort()).toEqual(['guest-cus_walkin', 'user-ivo']);
      // The mark is the LAST fact, after the one contact.
      expect(lines('staff-visit-client-guest-cus_walkin')).toEqual([
        { icon: 'contact.phone', text: '+359 88 812 3123' },
        { icon: 'account.anonymous', text: 'Без профил' },
      ]);
      expect(text(host, 'staff-visit-client-no-account-guest-cus_walkin')).toBe(
        'Без профил',
      );
      // An account says nothing of the kind.
      expect(find(host, 'staff-visit-client-no-account-user-ivo')).toBeNull();
      expect(lines('staff-visit-client-user-ivo')).toEqual([]);
      // Their number, typed whole: they lead, badged, and the create row
      // steps behind them — no second record for the same person.
      type('0888123123');
      const order = [
        ...host.querySelectorAll(
          '[data-testid="staff-visit-create-group"] > li > [data-testid], [data-testid="staff-visit-client-results"] > li > [data-testid]',
        ),
      ].map((row) => row.getAttribute('data-testid'));
      expect(order).toEqual([
        'staff-visit-client-guest-cus_walkin',
        'staff-visit-new-client',
      ]);
      expect(text(host, 'staff-visit-client-exact-guest-cus_walkin')).toBe(
        'Вече е клиент',
      );
      // Picked, the mark follows them into «На посещението».
      click(host, 'staff-visit-client-guest-cus_walkin');
      expect(
        find(host, 'staff-visit-picked-guest-cus_walkin')?.querySelector(
          '[data-testid="staff-visit-client-no-account-guest-cus_walkin"]',
        ),
      ).not.toBeNull();
    });

    it("reads a typed number as the shop's international one before it is whole", () => {
      const host = render();
      click(host, 'staff-visit-add-client');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      const type = (value: string) => {
        query.value = value;
        query.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      // The trunk zero becomes «+359» as it is typed (owner, 2026-09-22).
      type('088 76');
      expect(text(host, 'staff-visit-new-client-phone')).toBe('+359 88 76');
      // A code typed stays the code typed.
      type('+44 20 7946');
      expect(text(host, 'staff-visit-new-client-phone')).toBe('+44 20 7946');
      // Whole, it prints the way the profile prints it and opens the form
      // with the E.164 in front of the field.
      type('0887654321');
      expect(text(host, 'staff-visit-new-client-phone')).toBe(
        '+359 88 765 4321',
      );
    });

    it('takes Return as the answer: the one match onto the visit, or the form when nobody matches', () => {
      fixture.componentRef.setInput('uiClients', [
        {
          id: 'user-petar',
          label: 'Петър Ганев',
          phone: '+359 88 222 3344',
          phoneHref: 'tel:+359882223344',
          meta: null,
        },
      ]);
      const host = render();
      click(host, 'staff-visit-add-client');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      const type = (value: string) => {
        query.value = value;
        query.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      const enter = () => {
        query.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
      };
      type('0882223');
      enter();
      expect(find(host, 'staff-visit-picked-user-petar')).not.toBeNull();
      // `query` is protected — the template's, not the world's — so the spec
      // reads it through the same test-visible shape the dashboard spec uses.
      const queryOf = () =>
        (
          fixture.componentInstance as unknown as { query: () => string }
        ).query();
      expect(queryOf()).toBe('');
      type('Никой Никоев');
      enter();
      expect(find(host, 'staff-visit-page')?.dataset['visitPage']).toBe(
        'clientNew',
      );
      expect(
        (find(host, 'staff-visit-new-name') as HTMLInputElement).value,
      ).toBe('Никой Никоев');
    });

    it('answers from the book on the keystroke, and keeps those rows in place when the index lands', () => {
      fixture.componentRef.setInput('uiClients', []);
      fixture.componentRef.setInput('uiClientSections', [
        {
          id: 'today',
          title: 'Днес',
          clients: [
            {
              id: 'user-kiril',
              label: 'Кирил Тодоров',
              phone: '+359 88 444 5566',
              phoneHref: 'tel:+359884445566',
              meta: '11:00',
              email: 'kiril@test.local',
            },
          ],
        },
      ]);
      fixture.componentRef.setInput('uiClientBook', [
        {
          id: 'user-kiril',
          label: 'Кирил Тодоров',
          phone: '+359 88 444 5566',
          phoneHref: 'tel:+359884445566',
          meta: null,
          email: 'kiril@test.local',
        },
        {
          id: 'user-kina',
          label: 'Кина Кирова',
          phone: '+359 88 000 1122',
          phoneHref: 'tel:+359880001122',
          meta: null,
        },
      ]);
      const host = render();
      click(host, 'staff-visit-add-client');
      const ids = () =>
        [
          ...host.querySelectorAll(
            '[data-testid="staff-visit-client-results"] [role="checkbox"]',
          ),
        ].map((row) =>
          row.getAttribute('data-testid')?.replace('staff-visit-client-', ''),
        );
      // Nothing typed: the book is never LISTED — only the sections are.
      expect(ids()).toEqual([]);
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      const type = (value: string) => {
        query.value = value;
        query.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      // By mail, by number, by name — with no answer from the index at all.
      type('kiril@');
      expect(ids()).toEqual(['user-kiril']);
      type('0884445566');
      expect(ids()).toEqual(['user-kiril']);
      expect(text(host, 'staff-visit-client-exact-user-kiril')).toBe(
        'Вече е клиент',
      );
      type('ки');
      expect(ids()).toEqual(['user-kiril', 'user-kina']);
      // The index lands: a new person joins BELOW, the book's rows stay put,
      // and the profile's fields replace the snapshot's.
      fixture.componentRef.setInput('uiClients', [
        {
          id: 'user-kircho',
          label: 'Кирчо Ненов',
          phone: null,
          phoneHref: null,
          meta: null,
        },
        {
          id: 'user-kina',
          label: 'Кина Кирова-Димова',
          phone: '+359 88 000 1122',
          phoneHref: 'tel:+359880001122',
          meta: null,
        },
      ]);
      fixture.detectChanges();
      expect(ids()).toEqual(['user-kiril', 'user-kina', 'user-kircho']);
      expect(find(host, 'staff-visit-client-user-kina')?.textContent).toContain(
        'Кина Кирова-Димова',
      );
    });

    it('makes Return wait for the index rather than race it, unless the match is exact', () => {
      fixture.componentRef.setInput('uiClients', []);
      fixture.componentRef.setInput('uiClientBook', [
        {
          id: 'user-marto',
          label: 'Мартин Илиев',
          phone: '+359 88 765 4321',
          phoneHref: 'tel:+359887654321',
          meta: null,
        },
      ]);
      const host = render();
      click(host, 'staff-visit-add-client');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      const type = (value: string) => {
        query.value = value;
        query.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      const enter = () => {
        query.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        );
        fixture.detectChanges();
      };
      // The book's one «Мартин» may be one of three: Return waits.
      fixture.componentRef.setInput('uiClientSearching', true);
      type('март');
      enter();
      expect(find(host, 'staff-visit-picked-user-marto')).toBeNull();
      // The index answers with a second one — nobody is picked for the desk.
      fixture.componentRef.setInput('uiClients', [
        {
          id: 'user-martina',
          label: 'Мартина Колева',
          phone: null,
          phoneHref: null,
          meta: null,
        },
      ]);
      fixture.componentRef.setInput('uiClientSearching', false);
      fixture.detectChanges();
      expect(find(host, 'staff-visit-picked-user-marto')).toBeNull();
      expect(
        (
          fixture.componentInstance as unknown as { query: () => string }
        ).query(),
      ).toBe('март');
      // A whole number is somebody's whatever the index says: no waiting.
      fixture.componentRef.setInput('uiClientSearching', true);
      type('0887654321');
      enter();
      expect(find(host, 'staff-visit-picked-user-marto')).not.toBeNull();
      // And a wait that ends with the one match still standing picks them.
      fixture.componentRef.setInput('uiClients', []);
      fixture.componentRef.setInput('uiClientBook', [
        {
          id: 'user-petar',
          label: 'Петър Ганев',
          phone: null,
          phoneHref: null,
          meta: null,
        },
      ]);
      type('петър');
      enter();
      expect(find(host, 'staff-visit-picked-user-petar')).toBeNull();
      fixture.componentRef.setInput('uiClientSearching', false);
      fixture.detectChanges();
      expect(find(host, 'staff-visit-picked-user-petar')).not.toBeNull();
    });

    it('turns a quiet ring in the field while the owner is looking somebody up', () => {
      const host = render();
      click(host, 'staff-visit-add-client');
      expect(find(host, 'staff-visit-client-searching')).toBeNull();
      fixture.componentRef.setInput('uiClientSearching', true);
      fixture.detectChanges();
      expect(find(host, 'staff-visit-client-searching')?.tagName).toBe(
        'UI-PROGRESS-VIEW',
      );
    });

    it('folds the large title while the search is engaged — focused, or holding a query', () => {
      const host = render();
      click(host, 'staff-visit-add-client');
      const editor = fixture.componentInstance;
      const headline = () =>
        find(host, 'staff-visit-client-headline')?.hasAttribute('data-folded');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      expect(editor.searchEngaged()).toBe(false);
      expect(headline()).toBe(false);
      // Focus alone folds it: the field rises under the bar before a key lands.
      query.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      expect(editor.searchEngaged()).toBe(true);
      expect(headline()).toBe(true);
      // Leaving the field EMPTY brings it back…
      query.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(headline()).toBe(false);
      // …but a query still standing is a list still being read.
      query.dispatchEvent(new Event('focus'));
      query.value = 'март';
      query.dispatchEvent(new Event('input'));
      query.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(headline()).toBe(true);
      // Back at the root nothing is engaged; a page re-opened starts unfolded.
      query.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      editor.pop();
      fixture.detectChanges();
      expect(editor.searchEngaged()).toBe(false);
      click(host, 'staff-visit-add-client');
      expect(editor.searchEngaged()).toBe(false);
      expect(
        find(host, 'staff-visit-client-headline')?.hasAttribute('data-folded'),
      ).toBe(false);
    });

    it("opens at its own top: the SHEET's scroller goes back to zero, not only the host", () => {
      const host = render();
      // The sheet owns the scrolling; the editor is a child of its scroller.
      const sheet = document.createElement('ui-sheet');
      const scroller = document.createElement('div');
      sheet.append(scroller);
      host.parentElement?.append(sheet);
      scroller.append(host);
      scroller.scrollTop = 50;
      expect(scroller.scrollTop).toBe(50);
      click(host, 'staff-visit-add-client');
      expect(scroller.scrollTop).toBe(0);
    });

    it('tells the owner the page opened, so the sections can be loaded', () => {
      const host = render();
      let browsed = 0;
      fixture.componentInstance.clientsBrowsed.subscribe(() => browsed++);
      click(host, 'staff-visit-add-client');
      expect(browsed).toBe(1);
    });
  });

  describe('the photos of the visit', () => {
    // Owner, 2026-09-17: "attach / take pictures to an appointment, with
    // meta on them: who — barber, client, appointment".
    const PHOTOS: readonly VisitEditorPhoto[] = [
      {
        id: AppointmentPhotoId.of('p-1'),
        appointmentId: AppointmentId.of('appointment-1'),
        clientCustomerId: null,
        takenByUserId: null,
        path: 'appointmentPhotos/appointment-1/p-1.jpg',
        barberId: BarberId.of('ivan'),
        url: 'https://cdn/p1.jpg',
        takenAtUtcMs: utcMs('2026-08-26T09:05:00.000Z'),
        barberName: 'Иван Колев',
        clientLabel: 'Георги Петров',
        width: 1600,
        height: 1200,
        photoOrigin: PhotoOrigin.Shot,
        label: null,
      },
      {
        id: AppointmentPhotoId.of('p-2'),
        appointmentId: AppointmentId.of('appointment-1'),
        clientCustomerId: null,
        takenByUserId: null,
        path: 'appointmentPhotos/appointment-1/p-2.jpg',
        barberId: BarberId.of('gone'),
        url: 'https://cdn/p2.jpg',
        takenAtUtcMs: utcMs('2026-08-26T09:40:00.000Z'),
        barberName: null,
        clientLabel: 'Георги Петров',
        width: null,
        height: null,
        photoOrigin: PhotoOrigin.Shot,
        label: null,
      },
    ];
    /** One of the shop's own pictures, pointed at from the gallery page. */
    const ADOPTED: VisitEditorPhoto = {
      id: AppointmentPhotoId.of('p-3'),
      appointmentId: AppointmentId.of('appointment-1'),
      clientCustomerId: null,
      takenByUserId: null,
      path: '/work/modern-cut.jpg',
      barberId: BarberId.of('ivan'),
      url: '/work/modern-cut.jpg',
      takenAtUtcMs: utcMs('2026-08-26T10:00:00.000Z'),
      barberName: 'Иван Колев',
      clientLabel: 'Георги Петров',
      width: null,
      height: null,
      photoOrigin: PhotoOrigin.Library,
      label: 'Модерна визия',
    };
    const LIBRARY = [
      {
        id: 'svc-cut:0',
        url: '/work/scissors-trim.jpg',
        path: '/work/scissors-trim.jpg',
        label: 'Подстригване',
      },
      {
        id: 'svc-fade:1',
        url: '/work/fade-styling.jpg',
        path: '/work/fade-styling.jpg',
        label: 'Фейд',
      },
    ];
    /** A door in the open menu, by its test id. */
    const pickDoor = (host: HTMLElement, testId: string) => {
      const door = host.querySelector<HTMLElement>(
        `ui-menu[data-open] [data-testid="${testId}"]`,
      );
      if (door === null) throw new Error(`no door ${testId}`);
      door.click();
      fixture.detectChanges();
    };
    /** The sheet's own clock for a photo — the shop's zone, so the host's cannot fail the test. */
    const when = (utcEpochMs: number) =>
      new Intl.DateTimeFormat('bg-BG', {
        timeZone: FIXTURE_TIME_ZONE,
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(utcEpochMs);

    it('shows the pictures taken as a grid under the note, each a door, and the add row over a bare image input', () => {
      const host = render(visit({ photos: PHOTOS }));
      const group = find(host, 'staff-visit-photos');
      expect(group?.classList.contains('ui-list-group')).toBe(true);
      expect(
        group?.previousElementSibling?.contains(
          find(host, 'staff-visit-add-note'),
        ),
      ).toBe(true);
      const doors = [
        ...(find(host, 'staff-visit-photo-grid')?.querySelectorAll('button') ??
          []),
      ];
      expect(doors.map((door) => door.getAttribute('data-testid'))).toEqual([
        'staff-visit-photo-p-1',
        'staff-visit-photo-p-2',
      ]);
      expect(doors[0]?.getAttribute('aria-label')).toBe(
        `Снимка от ${when(PHOTOS[0]!.takenAtUtcMs)}`,
      );
      const thumb = doors[0]?.querySelector('ui-async-image');
      expect(thumb?.getAttribute('style')).toContain('aspect-ratio');
      expect(
        thumb?.querySelector('img')?.getAttribute('src') ??
          thumb?.getAttribute('ng-reflect-ui-src') ??
          'https://cdn/p1.jpg',
      ).toContain('p1.jpg');
      // The add row: the note's own grammar, and its doors in the DS menu
      // (owner, 2026-09-17: "why is it not using our ui menu the other
      // dropdowns are using?") as COMMANDS (R13, ≙ SwiftUI's `Menu {
      // Button(…) }`): the camera, the phone's pictures, the shop's — each
      // opens, none is chosen. The phone's picker is one hidden input at
      // the root, reached from the «От устройството» door inside its own
      // tap.
      fixture.componentRef.setInput('uiCamera', true);
      fixture.detectChanges();
      const add = find(host, 'staff-visit-add-photo') as HTMLButtonElement;
      expect(add.tagName).toBe('BUTTON');
      expect(add.disabled).toBe(false);
      expect(add.getAttribute('aria-haspopup')).toBe('menu');
      expect(
        add.querySelector('[uileading] ui-icon[data-name="action.add"]'),
      ).not.toBeNull();
      click(host, 'staff-visit-add-photo');
      const menu = host.querySelector('ui-menu[data-open]');
      // List-row menu items inside a list group, with no radio selection.
      expect(menu?.querySelector('ui-list-group')).not.toBeNull();
      expect(menu?.querySelector('[role="menuitemradio"]')).toBeNull();
      const menuDoors = [
        ...(menu?.querySelectorAll('[role="menuitem"]') ?? []),
      ];
      expect(menuDoors.map((door) => door.getAttribute('data-testid'))).toEqual(
        [
          'staff-visit-photo-take',
          'staff-visit-photo-upload',
          'staff-visit-photo-system',
        ],
      );
      expect(menuDoors.map((door) => door.tagName)).toEqual([
        'BUTTON',
        'BUTTON',
        'BUTTON',
      ]);
      expect(
        menuDoors.map((door) => [
          door.getAttribute('data-menu-item-style'),
          door.getAttribute('aria-checked'),
          door.classList.contains('ui-list-row'),
        ]),
      ).toEqual([
        ['row', null, true],
        ['row', null, true],
        ['row', null, true],
      ]);
      expect(
        menuDoors.map((door) =>
          door.querySelector('ui-icon')?.hasAttribute('uileading'),
        ),
      ).toEqual([true, true, true]);
      expect(text(host, 'staff-visit-photo-take')).toBe('Снимай');
      expect(
        menuDoors[0]?.querySelector('ui-icon[data-name="media.camera"]'),
      ).not.toBeNull();
      expect(text(host, 'staff-visit-photo-upload')).toBe('От устройството');
      expect(
        menuDoors[1]?.querySelector('ui-icon[data-name="media.library"]'),
      ).not.toBeNull();
      expect(text(host, 'staff-visit-photo-system')).toBe('От галерията');
      expect(
        menuDoors[2]?.querySelector('ui-icon[data-name="media.gallery"]'),
      ).not.toBeNull();
      const library = find(
        host,
        'staff-visit-photo-library',
      ) as HTMLInputElement;
      expect(library.type).toBe('file');
      expect(library.getAttribute('accept')).toBe('image/*');
      expect(library.hasAttribute('multiple')).toBe(true);
      expect(library.hidden).toBe(true);
      const opened = vi.spyOn(library, 'click');
      pickDoor(host, 'staff-visit-photo-upload');
      expect(opened).toHaveBeenCalledTimes(1);
      expect(host.querySelector('ui-menu[data-open]')).toBeNull();
      // No camera to ask for: that door is not offered.
      fixture.componentRef.setInput('uiCamera', false);
      fixture.detectChanges();
      click(host, 'staff-visit-add-photo');
      expect(
        host.querySelector(
          'ui-menu[data-open] [data-testid="staff-visit-photo-take"]',
        ),
      ).toBeNull();
      expect(
        host.querySelector(
          'ui-menu[data-open] [data-testid="staff-visit-photo-system"]',
        ),
      ).not.toBeNull();
      pickDoor(host, 'staff-visit-photo-system');
      fixture.componentInstance.pop();
      fixture.detectChanges();
      // Nothing taken yet: the add row alone.
      const bare = render(
        visit({
          appointmentId: AppointmentId.of('appointment-2'),
          rowId: 'appointment-2#ivan',
        }),
      );
      expect(find(bare, 'staff-visit-photo-grid')).toBeNull();
      expect(find(bare, 'staff-visit-add-photo')).not.toBeNull();
    });

    it('keeps retained photos accessible on a sealed party but offers no new attachment or note', () => {
      const host = render(visit({ attachmentsClosed: true, photos: PHOTOS }));
      expect(find(host, 'staff-visit-add-note')).toBeNull();
      expect(find(host, 'staff-visit-note-field')).toBeNull();
      expect(find(host, 'staff-visit-add-photo')).toBeNull();
      expect(find(host, 'staff-visit-photo-grid')).not.toBeNull();
    });

    it('turns its ring while a photo is on its way, keeps the pictures of a visit that is gone without the add row, and hangs nothing on a draft', () => {
      const busy = render(visit({ photos: PHOTOS, photoBusy: true }));
      const add = find(busy, 'staff-visit-add-photo') as HTMLButtonElement;
      expect(add.disabled).toBe(true);
      expect(add.getAttribute('aria-busy')).toBe('true');
      // The row asks for the small spinner: SwiftUI's ProgressView keeps
      // its size in a row, so `uiControlSize="small"` is written on it.
      expect(
        add
          .querySelector('ui-progress-view')
          ?.getAttribute('data-control-size'),
      ).toBe('small');

      const gone = render(
        visit({
          appointmentId: AppointmentId.of('appointment-3'),
          rowId: 'appointment-3#ivan',
          photos: PHOTOS,
          bookingStatus: BookingStatus.Cancelled,
          statusLabel: 'Отказан',
          primaryVerb: null,
          overflowVerbs: [],
          resolution: {
            bookingStatus: BookingStatus.Cancelled,
            by: CancelledSide.Shop,
            whenLabel: '11:51',
            detail: null,
          },
        }),
      );
      expect(find(gone, 'staff-visit-photo-grid')).not.toBeNull();
      expect(find(gone, 'staff-visit-add-photo')).toBeNull();

      const draft = render(
        visit({ appointmentId: null, rowId: '', photos: [] }),
      );
      expect(find(draft, 'staff-visit-photos')).toBeNull();
    });

    it('opens a picture as a VIEWER — full-bleed in its own shape, the facts as rows beneath it, the people with their faces — and «Изтрий» in the dock takes it down and comes back', () => {
      const host = render(visit({ photos: PHOTOS }));
      fixture.componentRef.setInput('uiBarbers', [
        {
          id: 'ivan',
          label: 'Иван Колев',
          tone: 1,
          avatarSrc: '/barbers/ivan.jpg',
        },
      ]);
      fixture.detectChanges();
      const removed: string[] = [];
      fixture.componentInstance.photoRemoved.subscribe((id) =>
        removed.push(id),
      );
      click(host, 'staff-visit-photo-p-1');
      expect(
        find(host, 'staff-visit-page')?.getAttribute('data-visit-page'),
      ).toBe('photo');
      // No title: the header names the day, as Photos does (R59, 12:05 in
      // the shop's clock on 26.08), and the page's own heading is for
      // assistive tech alone.
      expect(fixture.componentInstance.pageTitle()).toBe('26.08');
      const heading = host.querySelector('#staff-visit-page-title');
      expect(heading?.textContent?.trim()).toBe('26.08');
      expect(heading?.hasAttribute('uivisuallyhidden')).toBe(true);
      // …so the shell shows the bar's title from rest: no large title will
      // ever scroll under it to bring the compact one in.
      expect(fixture.componentInstance.pageHasNoLargeTitle()).toBe(true);
      // A page pads nothing above a large title: the head places its
      // title as the bar's second row («Large titles»,
      // docs/styling-conventions.md). A page the bar names from rest, as
      // this one, keeps the regular room above its first thing (the photo
      // and the wallet 16 under the bar).
      expect(
        find(host, 'staff-visit-page')?.hasAttribute('data-title-in-bar'),
      ).toBe(true);
      const sheet = readFileSync(
        resolve(
          __dirname,
          '../../../../working-hours/src/lib/editor-styles/staff-visit-editor.css',
        ),
        'utf8',
      );
      expect(sheet).toMatch(
        /\.staff-visit__page \{\s*padding-block-start: 0;\s*\}/,
      );
      expect(sheet).toMatch(
        /\.staff-visit__page\[data-title-in-bar\] \{\s*padding-block-start: var\(--sys-space-regular\);\s*\}/,
      );
      // The picture, full-bleed, in its own shape — nothing drawn over it.
      const hero = find(host, 'staff-visit-photo-page');
      expect(hero?.classList.contains('staff-visit__photo-hero')).toBe(true);
      expect(
        hero?.querySelector('ui-async-image')?.getAttribute('style'),
      ).toContain('1600 / 1200');
      expect(hero?.querySelector('button, ui-avatar')).toBeNull();
      // The facts, as rows, by default (owner: "shown by default … user
      // rows"): the chair with the portrait and its legend, the client with
      // initials, then when — in the sheet's own person-row grammar.
      const info = find(host, 'staff-visit-photo-info');
      expect(info?.classList.contains('ui-list-group')).toBe(true);
      expect(info?.hasAttribute('inert')).toBe(false);
      const chairRow = find(host, 'staff-visit-photo-chair-row');
      expect(chairRow?.getAttribute('data-alignment')).toBe('leading');
      expect(
        chairRow
          ?.querySelector('[uileading] ui-avatar img')
          ?.getAttribute('src'),
      ).toBe('/barbers/ivan.jpg');
      expect(
        chairRow
          ?.querySelector('.staff-visit__swatch')
          ?.getAttribute('data-barber-tone'),
      ).toBe('1');
      expect(text(host, 'staff-visit-photo-chair')).toBe('Иван Колев');
      expect(chairRow?.textContent).toContain('Бръснар');
      const clientRow = find(host, 'staff-visit-photo-client-row');
      expect(
        clientRow
          ?.querySelector('[uileading] ui-avatar .ui-avatar__fallback')
          ?.textContent?.trim(),
      ).toBe('ГП');
      expect(clientRow?.querySelector('[uileading] ui-avatar img')).toBeNull();
      expect(text(host, 'staff-visit-photo-client')).toBe('Георги Петров');
      expect(clientRow?.textContent).toContain('Клиент');
      // «Снимано» says only what the bar does not: the time, never the day
      // again (wave D r4).
      expect(text(host, 'staff-visit-photo-when')).toBe('12:05');
      expect(text(host, 'staff-visit-photo-when')).not.toContain('26');
      // The dock: no bill, no save — the one red act.
      expect(find(host, 'staff-visit-save')).toBeNull();
      expect(find(host, 'staff-visit-total')).toBeNull();
      const remove = find(host, 'staff-visit-photo-remove');
      expect(remove?.getAttribute('data-role')).toBe('destructive');
      // The bar's glass, in the role's red ink (R13).
      expect(remove?.getAttribute('data-button-style')).toBe('glass');
      expect(text(host, 'staff-visit-photo-remove')).toBe('Изтрий снимката');
      click(host, 'staff-visit-photo-remove');
      expect(removed).toEqual(['p-1']);
      expect(find(host, 'staff-visit-page')).toBeNull();
      // A picture that never said its shape is drawn 4:3; a chair the sheet
      // no longer knows and the photo never named has no row at all.
      click(host, 'staff-visit-photo-p-2');
      expect(
        find(host, 'staff-visit-photo-page')
          ?.querySelector('ui-async-image')
          ?.getAttribute('style'),
      ).toContain('4 / 3');
      expect(find(host, 'staff-visit-photo-chair-row')).toBeNull();
      expect(find(host, 'staff-visit-photo-client-row')).not.toBeNull();
      expect(text(host, 'staff-visit-photo-client')).toBe('Георги Петров');
    });

    it('offers «Добави в галерията на услугата» where the system does — a menu naming each gallery, a line saying up front whether it shows — and hands the pick up', () => {
      const CUT = ServiceId.of('svc-cut');
      const BEARD = ServiceId.of('svc-beard');
      const offered = (
        over: Partial<NonNullable<VisitEditorPhoto['gallery']>> = {},
      ): VisitEditorPhoto => ({
        ...(PHOTOS[0] as VisitEditorPhoto),
        gallery: {
          services: [
            { id: CUT, label: 'Класическа подстрижка' },
            { id: BEARD, label: 'Оформяне на брада' },
          ],
          showsNow: false,
          busy: false,
          ...over,
        },
      });
      const host = render(
        visit({ photos: [offered(), PHOTOS[1] as VisitEditorPhoto] }),
      );
      const picks: VisitEditorGalleryPick[] = [];
      fixture.componentInstance.photoToGallery.subscribe((pick) =>
        picks.push(pick),
      );
      click(host, 'staff-visit-photo-p-1');
      expect(
        find(host, 'staff-visit-photo-gallery')?.getAttribute('aria-label'),
      ).toBe('Галерия на услугата');
      expect(text(host, 'staff-visit-photo-gallery-add')).toBe(
        'Добави в галерията на услугата',
      );
      // Said BEFORE the tap: the client has not agreed, so it will wait.
      expect(text(host, 'staff-visit-photo-gallery-note')).toBe(
        'Клиентът още не е дал съгласие — снимката ще чака, видима само за екипа.',
      );
      click(host, 'staff-visit-photo-gallery-add');
      expect(
        host
          .querySelector(
            'ui-menu[data-open] [data-testid="staff-visit-photo-gallery-svc-cut"]',
          )
          ?.textContent?.trim(),
      ).toBe('Класическа подстрижка');
      pickDoor(host, 'staff-visit-photo-gallery-svc-beard');
      expect(picks).toEqual([{ photoId: 'p-1', serviceId: BEARD }]);
      // The page stays — the notice says where it went.
      expect(find(host, 'staff-visit-photo-page')).not.toBeNull();
      fixture.componentInstance.pop();
      fixture.detectChanges();
      // A photo the system offers to no gallery has no row at all.
      click(host, 'staff-visit-photo-p-2');
      expect(find(host, 'staff-visit-photo-gallery')).toBeNull();
      fixture.componentInstance.pop();
      fixture.detectChanges();

      // The client agreed: it shows at once. An add on its way holds the row.
      const agreed = render(
        visit({
          appointmentId: AppointmentId.of('appointment-2'),
          rowId: 'appointment-2#ivan',
          photos: [offered({ showsNow: true, busy: true })],
        }),
      );
      click(agreed, 'staff-visit-photo-p-1');
      expect(text(agreed, 'staff-visit-photo-gallery-note')).toBe(
        'Клиентът е съгласен — снимката ще се покаже веднага.',
      );
      const add = find(
        agreed,
        'staff-visit-photo-gallery-add',
      ) as HTMLButtonElement;
      expect(add.disabled).toBe(true);
      expect(add.getAttribute('aria-busy')).toBe('true');
      fixture.componentInstance.pop();
      fixture.detectChanges();

      // The record not read yet: no line — nothing is guessed.
      const unread = render(
        visit({
          appointmentId: AppointmentId.of('appointment-3'),
          rowId: 'appointment-3#ivan',
          photos: [offered({ showsNow: null })],
        }),
      );
      click(unread, 'staff-visit-photo-p-1');
      expect(find(unread, 'staff-visit-photo-gallery-add')).not.toBeNull();
      expect(find(unread, 'staff-visit-photo-gallery-note')).toBeNull();
    });

    it('words a picture’s moment and the money in the active language — `en-GB` in English, as Bulgaria writes it in Bulgarian (OR-5, DEP-F4)', async () => {
      // The fixture's own words stay Bulgarian in either language; the
      // moment and the money are `Intl`'s, in the language's own tag.
      const transloco = TestBed.inject(TranslocoService);
      transloco.setActiveLang('en');
      await firstValueFrom(transloco.selectTranslation('en'));
      const host = render(visit({ photos: PHOTOS, tipCents: cents(200) }));
      const door = find(host, 'staff-visit-photo-p-1');
      expect(door?.getAttribute('aria-label')).toBe('Снимка от 26 Aug, 12:05');
      expect(text(host, 'staff-visit-dock-tip')).toBe('+€2.00 бакшиш');
      click(host, 'staff-visit-photo-p-1');
      // The bar's day in British order; the time the bar leaves unsaid.
      expect(fixture.componentInstance.pageTitle()).toBe('26/08');
      expect(text(host, 'staff-visit-photo-when')).toBe('12:05');
    });

    it('words the same moment as Bulgaria writes it in Bulgarian, the year only outside this one (R59)', () => {
      // Last March's picture: 09:05 on 6 March 2025 in the shop's clock.
      const lastYear: VisitEditorPhoto = {
        id: AppointmentPhotoId.of('p-old'),
        appointmentId: AppointmentId.of('appointment-1'),
        clientCustomerId: null,
        takenByUserId: null,
        path: 'appointmentPhotos/appointment-1/p-old.jpg',
        barberId: BarberId.of('ivan'),
        url: 'https://cdn/p-old.jpg',
        takenAtUtcMs: utcMs('2025-03-06T07:05:00.000Z'),
        barberName: 'Иван Колев',
        clientLabel: 'Георги Петров',
        width: null,
        height: null,
        photoOrigin: PhotoOrigin.Shot,
        label: null,
      };
      const host = render(visit({ photos: [...PHOTOS, lastYear] }));
      expect(
        find(host, 'staff-visit-photo-p-1')?.getAttribute('aria-label'),
      ).toBe('Снимка от 26.08, 12:05');
      click(host, 'staff-visit-photo-p-old');
      expect(fixture.componentInstance.pageTitle()).toBe('6.03.2025 г.');
      expect(text(host, 'staff-visit-photo-when')).toBe('09:05');
    });

    it('draws the person the photo names with the face the picked row has — as the chair keeps its portrait', () => {
      // The VM brings the person with a name and a number only; the book
      // has his face, as the picked group reads it (review, 2026-09-28).
      const host = render(
        visit({
          photos: PHOTOS,
          clientLabel: 'Георги Петров',
          clientUserId: CoreUserId.of('user-georgi'),
        }),
      );
      fixture.componentRef.setInput('uiClientBook', [
        {
          id: 'user-georgi',
          label: 'Георги Петров',
          phone: null,
          phoneHref: null,
          meta: null,
          avatarSrc: '/clients/georgi.jpg',
        },
      ]);
      fixture.detectChanges();
      click(host, 'staff-visit-photo-p-1');
      const clientRow = find(host, 'staff-visit-photo-client-row');
      expect(
        clientRow
          ?.querySelector('[uileading] ui-avatar img')
          ?.getAttribute('src'),
      ).toBe('/clients/georgi.jpg');
      expect(text(host, 'staff-visit-photo-client')).toBe('Георги Петров');
    });

    it('draws a photo’s face by the person’s id, never a namesake’s (BUG-9)', () => {
      const face = (clientId: string, src: string, customerId?: string) => ({
        id: clientId,
        label: 'Георги Петров',
        phone: null,
        phoneHref: null,
        meta: null,
        avatarSrc: src,
        customerId: customerId === undefined ? null : CustomerId.of(customerId),
      });
      const faceOnPhotoPage = (
        photo: Partial<VisitEditorPhoto>,
        overrides: Partial<VisitEditorVm> = {},
      ): string | null | undefined => {
        const host = render(
          visit({
            photos: [{ ...(PHOTOS[0] as VisitEditorPhoto), ...photo }],
            clientLabel: 'Георги Петров',
            people: [
              { ...face('user-a', '/a.jpg'), email: null },
              { ...face('user-b', '/b.jpg'), email: null },
            ] as unknown as VisitEditorVm['people'],
            ...overrides,
          }),
        );
        fixture.componentRef.setInput('uiClientBook', [
          face('user-a', '/a.jpg', 'customer-a'),
          face('user-b', '/b.jpg', 'customer-b'),
        ]);
        fixture.detectChanges();
        click(host, 'staff-visit-photo-p-1');
        return find(host, 'staff-visit-photo-client-row')
          ?.querySelector('[uileading] ui-avatar img')
          ?.getAttribute('src');
      };
      // Two of one name on the visit: the photo's record says which.
      expect(
        faceOnPhotoPage({ clientCustomerId: CustomerId.of('customer-b') }),
      ).toBe('/b.jpg');
      // A record nobody on the visit holds is nobody's face, namesake or not.
      expect(
        faceOnPhotoPage({ clientCustomerId: CustomerId.of('customer-z') }),
      ).toBeUndefined();
    });

    it('keeps the face of a companion the book does not list: no id, so the label (BUG-9)', () => {
      const host = render(
        visit({
          photos: [
            {
              ...(PHOTOS[0] as VisitEditorPhoto),
              clientLabel: 'Иво Колев',
              clientCustomerId: CustomerId.of('customer-son'),
            },
          ],
          people: [
            {
              id: draftPersonKey('user-son'),
              label: 'Иво Колев',
              phone: null,
              phoneHref: null,
              meta: null,
              email: null,
              avatarSrc: '/son.jpg',
            },
          ],
        }),
      );
      click(host, 'staff-visit-photo-p-1');
      expect(
        find(host, 'staff-visit-photo-client-row')
          ?.querySelector('[uileading] ui-avatar img')
          ?.getAttribute('src'),
      ).toBe('/son.jpg');
    });

    it('hands every picked file up at once — a photo is not a draft — and leaves the draft clean', () => {
      const host = render(visit({ photos: [] }));
      const picked: string[] = [];
      fixture.componentInstance.photoPicked.subscribe((file) =>
        picked.push(file.name),
      );
      const input = find(host, 'staff-visit-photo-library') as HTMLInputElement;
      Object.defineProperty(input, 'files', {
        value: [
          new File(['a'], 'before.jpg', { type: 'image/jpeg' }),
          new File(['b'], 'after.png', { type: 'image/png' }),
        ],
        configurable: true,
      });
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(picked).toEqual(['before.jpg', 'after.png']);
      expect(host.hasAttribute('data-dirty')).toBe(false);
      expect(find(host, 'staff-visit-save')).toBeNull();
    });

    it("takes the camera as a page — the DS viewfinder with the shutter in the dock — and offers the phone's picker where there is no camera", () => {
      const host = render(visit({ photos: [] }));
      fixture.componentRef.setInput('uiCamera', true);
      fixture.detectChanges();
      click(host, 'staff-visit-add-photo');
      pickDoor(host, 'staff-visit-photo-take');
      expect(
        find(host, 'staff-visit-page')?.getAttribute('data-visit-page'),
      ).toBe('camera');
      expect(fixture.componentInstance.pageTitle()).toBe('Снимай');
      const camera = find(host, 'staff-visit-camera');
      expect(camera?.tagName).toBe('UI-CAMERA-CAPTURE');
      expect(camera?.querySelector('video')?.hasAttribute('playsinline')).toBe(
        true,
      );
      // This engine has no camera to ask: the viewfinder says so in the
      // sheet's words, and the dock offers the phone's picker in the
      // shutter's place — which pops the page and opens the picker.
      expect(camera?.getAttribute('data-state')).toBe('unsupported');
      expect(
        camera?.querySelector('[role="status"]')?.textContent?.trim(),
      ).toBe('Тук няма камера — качи снимка от телефона.');
      expect(find(host, 'staff-visit-shutter')).toBeNull();
      const library = find(
        host,
        'staff-visit-photo-library',
      ) as HTMLInputElement;
      const opened = vi.spyOn(library, 'click');
      click(host, 'staff-visit-camera-upload');
      expect(find(host, 'staff-visit-page')).toBeNull();
      expect(opened).toHaveBeenCalledTimes(1);
    });

    it("offers the shop's own pictures as a page — named, a tap assigns one and comes back — and says so on the photo's page", () => {
      const host = render(visit({ photos: [...PHOTOS, ADOPTED] }));
      fixture.componentRef.setInput('uiLibrary', LIBRARY);
      fixture.detectChanges();
      const adopted: string[] = [];
      fixture.componentInstance.libraryPicked.subscribe((image) =>
        adopted.push(image.id),
      );
      click(host, 'staff-visit-add-photo');
      pickDoor(host, 'staff-visit-photo-system');
      expect(
        find(host, 'staff-visit-page')?.getAttribute('data-visit-page'),
      ).toBe('library');
      expect(fixture.componentInstance.pageTitle()).toBe('От галерията');
      // The shared showcase gallery — the barber's and the service's own
      // sheets' — just pictures, no names (owner: "exactly the same"), the
      // mosaic only: no strip, no toggle (owner: "only a grid").
      const gallery = find(host, 'staff-visit-library');
      expect(gallery?.tagName).toBe('CR-SHOWCASE-GALLERY');
      expect(gallery?.querySelector('ui-grid')).not.toBeNull();
      expect(gallery?.querySelector('ui-scroll-row')).toBeNull();
      expect(gallery?.querySelector('button.ui-button')).toBeNull();
      const tiles = [...(gallery?.querySelectorAll('figure') ?? [])];
      expect(tiles.length).toBe(2);
      expect(
        gallery?.querySelector('figcaption, .staff-visit__photo-caption'),
      ).toBeNull();
      expect(tiles.every((tile) => tile.textContent?.trim() === '')).toBe(true);
      const picks = [
        ...(gallery?.querySelectorAll<HTMLButtonElement>(
          'button.showcase-gallery__pick',
        ) ?? []),
      ];
      expect(picks.length).toBe(2);
      expect(picks.map((pick) => pick.getAttribute('aria-checked'))).toEqual([
        'false',
        'false',
      ]);
      // Nothing picked: the dock's ✓ is the way back. PICKING, as Photos
      // does: a check on the tile, the count at the dock's leading edge,
      // «Добави» for them all; a second tap unmarks.
      expect(find(host, 'staff-visit-page-done')).not.toBeNull();
      expect(find(host, 'staff-visit-library-count')).toBeNull();
      picks[1]?.click();
      fixture.detectChanges();
      expect(picks[1]?.getAttribute('aria-checked')).toBe('true');
      expect(
        picks[1]?.querySelector(
          '.showcase-gallery__check ui-icon[data-name="checklist.done"]',
        ),
      ).not.toBeNull();
      // …in the BILL's own dress: the caption in the footnote over the
      // figure in the headline, tabular — the dock's total, counted.
      const count = find(host, 'staff-visit-library-count');
      expect(count?.classList.contains('staff-visit__total')).toBe(true);
      const caption = count?.querySelector('[data-font="footnote"]');
      expect(caption?.textContent?.trim()).toBe('Избрани');
      expect(caption?.getAttribute('data-foreground-style')).toBe('secondary');
      const figure = find(host, 'staff-visit-library-count-figure');
      expect(figure?.getAttribute('data-font')).toBe('headline');
      expect(figure?.getAttribute('data-weight')).toBe('semibold');
      expect(figure?.classList.contains('staff-visit__figures')).toBe(true);
      expect(text(host, 'staff-visit-library-count-figure')).toBe('1');
      expect(find(host, 'staff-visit-page-done')).toBeNull();
      expect(text(host, 'staff-visit-library-add')).toBe('Добави');
      picks[0]?.click();
      fixture.detectChanges();
      expect(text(host, 'staff-visit-library-count-figure')).toBe('2');
      picks[1]?.click();
      fixture.detectChanges();
      expect(picks[1]?.getAttribute('aria-checked')).toBe('false');
      expect(text(host, 'staff-visit-library-count-figure')).toBe('1');
      picks[1]?.click();
      fixture.detectChanges();
      // «Добави»: every picked picture, in the catalogue's order, and back.
      click(host, 'staff-visit-library-add');
      expect(adopted).toEqual(['svc-cut:0', 'svc-fade:1']);
      expect(find(host, 'staff-visit-page')).toBeNull();
      // Opening the gallery again starts with nothing picked.
      click(host, 'staff-visit-add-photo');
      pickDoor(host, 'staff-visit-photo-system');
      expect(find(host, 'staff-visit-library-count')).toBeNull();
      expect(find(host, 'staff-visit-page-done')).not.toBeNull();
      fixture.componentInstance.pop();
      fixture.detectChanges();
      // A picture pointed at says which of the shop's it is, on its page.
      click(host, 'staff-visit-photo-p-3');
      expect(text(host, 'staff-visit-photo-source')).toBe('Модерна визия');
      fixture.componentInstance.pop();
      fixture.detectChanges();
      click(host, 'staff-visit-photo-p-1');
      expect(find(host, 'staff-visit-photo-source')).toBeNull();
      fixture.componentInstance.pop();
      fixture.detectChanges();
      // Nothing in the gallery yet: the page says so.
      fixture.componentRef.setInput('uiLibrary', []);
      fixture.detectChanges();
      click(host, 'staff-visit-add-photo');
      pickDoor(host, 'staff-visit-photo-system');
      expect(find(host, 'staff-visit-library')).toBeNull();
      expect(text(host, 'staff-visit-library-empty')).toBe(
        'Още няма снимки в галерията.',
      );
    });
  });

  describe('the discount row and its page', () => {
    const GRANTS = [
      {
        grantId: 'grant-birthday',
        couponId: 'coupon-birthday',
        label: 'Рожден ден',
        value: {
          discountMethod: DiscountMethod.PercentOff,
          discountPercent: 20,
        },
        exclusive: true,
      },
      {
        grantId: 'grant-loyal',
        couponId: 'coupon-loyal',
        label: 'Постоянен клиент',
        value: {
          discountMethod: DiscountMethod.PercentOff,
          discountPercent: 5,
        },
        exclusive: false,
      },
    ];

    /** The shop's live codes — what the «Промо код» kind offers as cards. */
    const PROMOS = [
      {
        code: 'FIRST10',
        couponId: 'coupon-first10',
        label: 'Първо посещение',
        value: {
          discountMethod: DiscountMethod.PercentOff,
          discountPercent: 10,
        },
        exclusive: false,
      },
      {
        code: 'BEARD5',
        couponId: 'coupon-beard5',
        label: 'Брада −5 €',
        value: {
          discountMethod: DiscountMethod.FixedAmount,
          discountAmountCents: cents(500),
          discountCurrency: Currency.EUR,
        },
        exclusive: false,
      },
      {
        code: 'ALONE20',
        couponId: 'coupon-alone20',
        label: 'Само за нови',
        value: {
          discountMethod: DiscountMethod.PercentOff,
          discountPercent: 20,
        },
        exclusive: true,
      },
    ];

    const renderWith = (
      vm: VisitEditorVm = visit(),
      inputs: Record<string, unknown> = {},
    ) => {
      for (const [key, value] of Object.entries(inputs)) {
        fixture.componentRef.setInput(key, value);
      }
      return render(vm);
    };

    /** The row pushes the PAGE — the shell's own page, never a menu or a sheet. */
    const openPage = (host: HTMLElement) =>
      click(host, 'staff-visit-discount-row');
    const page = (host: HTMLElement) => find(host, 'staff-visit-page');
    const onPage = (host: HTMLElement) =>
      page(host)?.getAttribute('data-visit-page') === 'discount';
    /** The row's one-line reading of the bill. */
    const rowValue = (host: HTMLElement) =>
      text(host, 'staff-visit-discount-row-value');

    /** The «Вид» row's value — the pop-up's trigger, or the one kind stated. */
    const kindValue = (host: HTMLElement) =>
      text(host, 'staff-visit-discount-kind-value');

    /** The kinds the «Вид» pop-up offers, in order; closed again on the one in force. */
    const kindsOffered = (host: HTMLElement, current: string) => {
      click(host, 'staff-visit-discount-kind');
      const ids = [
        ...host.querySelectorAll(
          'ui-menu[data-open] button[data-testid^="staff-visit-discount-kind-"]',
        ),
      ].map((node) => node.getAttribute('data-testid'));
      pickOpen(host, `staff-visit-discount-kind-${current}`);
      return ids;
    };

    const pickKind = (host: HTMLElement, kind: string) => {
      click(host, 'staff-visit-discount-kind');
      pickOpen(host, `staff-visit-discount-kind-${kind}`);
    };

    /** The OFFERS on the page, in order — every ticket in a frame, whatever its state. */
    const offers = (host: HTMLElement) =>
      [
        ...host.querySelectorAll(
          '[data-testid="staff-visit-page"] [data-testid$="-list"] .ui-coupon-card',
        ),
      ].map((node) => node.getAttribute('data-testid'));

    /** The lines on the bill as the tickets the «Приложени» row unfolds — the evaluator's order, the vouchers after; in the tree folded or not. */
    const applied = (host: HTMLElement) =>
      [
        ...(find(host, 'staff-visit-discount-applied')?.querySelectorAll(
          ':scope > .ui-coupon-card',
        ) ?? []),
      ].map((node) => node.getAttribute('data-testid'));

    /** A ticket's state: on offer, applied, or blocked and muted. */
    const stateOf = (host: HTMLElement, testId: string) => {
      const card = find(host, testId);
      if (!card) return null;
      if (card.hasAttribute('data-applied')) return 'applied';
      if (card.hasAttribute('data-unavailable')) return 'blocked';
      return 'offer';
    };

    /** The figure on a ticket (the formatter's narrow no-break space read as one). */
    const valueOf = (host: HTMLElement, testId: string) =>
      find(host, testId)
        ?.querySelector('.ui-coupon-card__value')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();

    /** The chip on a ticket. */
    const detailOf = (host: HTMLElement, testId: string) =>
      find(host, testId)
        ?.querySelector('.ui-coupon-card__detail')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();

    const codeField = (host: HTMLElement) =>
      find(host, 'staff-visit-discount-code') as HTMLInputElement;

    /** Types into the code field — the dock's promise reads it; nothing is asked yet. */
    const typeCode = (host: HTMLElement, value: string) => {
      const field = codeField(host);
      field.value = value;
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    /** «Приложи …» — the one act, in the DOCK. */
    const apply = (host: HTMLElement) =>
      click(host, 'staff-visit-discount-apply');

    /** Types a code and applies it: now the owner is asked. */
    const askCode = (host: HTMLElement, value: string) => {
      typeCode(host, value);
      apply(host);
    };

    const applyButton = (host: HTMLElement) =>
      find(host, 'staff-visit-discount-apply') as HTMLButtonElement | null;

    const typeFigure = (field: HTMLInputElement, value: string) => {
      field.value = value;
      field.dispatchEvent(new Event('input'));
      field.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };

    const slide = (host: HTMLElement, testId: string, value: string) => {
      const slider = find(host, testId) as HTMLInputElement;
      slider.value = value;
      slider.dispatchEvent(new Event('input'));
      slider.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };

    const answer = (result: unknown) => {
      fixture.componentRef.setInput('uiPromoCode', result);
      fixture.detectChanges();
    };

    const promo = (
      code: string,
      label: string,
      value: unknown,
      exclusive = false,
    ) => ({
      code,
      promo: { label, value, exclusive },
      voucher: null,
      refusal: null,
    });

    it('prints a free service’s rule only where the coupon’s name does not already say it — never the saving on an offer (WP7 review r6)', () => {
      const host = renderWith(visit(), {
        uiGrants: [
          {
            grantId: 'grant-free-cut',
            couponId: 'coupon-free-cut',
            label: 'Безплатно подстригване',
            value: { discountMethod: DiscountMethod.FreeService },
            exclusive: true,
          },
          {
            grantId: 'grant-fifth',
            couponId: 'coupon-fifth',
            label: 'Пето подстригване',
            value: { discountMethod: DiscountMethod.FreeService },
            exclusive: true,
          },
        ],
      });
      openPage(host);
      // The name says it: the name alone — no «Безплатна услуга» under
      // «Безплатно подстригване», and no bill preview in its place.
      const named = find(host, 'staff-visit-discount-grant-grant-free-cut');
      expect(
        named?.querySelector('.ui-coupon-card__title')?.textContent?.trim(),
      ).toBe('Безплатно подстригване');
      expect(named?.querySelector('.ui-coupon-card__value')).toBeNull();
      expect(named?.querySelector('.ui-coupon-card__figures')).toBeNull();
      // Named by the words it prints (WCAG 2.5.3): no aria-label over them.
      expect(named?.hasAttribute('aria-label')).toBe(false);
      // A name that does not say it keeps the rule.
      expect(valueOf(host, 'staff-visit-discount-grant-grant-fifth')).toBe(
        'Безплатна услуга',
      );
      // Applied: its line on the bill says, in its chip, what it took.
      click(host, 'staff-visit-discount-grant-grant-free-cut');
      const line = find(host, 'staff-visit-discount-grant:grant-free-cut');
      expect(line?.querySelector('.ui-coupon-card__value')).toBeNull();
      expect(detailOf(host, 'staff-visit-discount-grant:grant-free-cut')).toBe(
        '−28,00 €',
      );
    });

    it("shows the value row that whispers the client's coupon, pushes the page, honours the coupon in place, and lays the ticket at the top of the page", () => {
      const host = renderWith(visit(), { uiGrants: GRANTS });
      const row = find(host, 'staff-visit-discount-row');
      expect(row?.tagName).toBe('BUTTON');
      expect(row?.closest('[data-testid="staff-visit-money"]')).not.toBeNull();
      // A VALUE row (owner, 2026-09-17: "Discount — None ›"): «Няма» in the
      // secondary ink, the › that promises the page, no plus; the coupon
      // the client holds whispered under the name — recognition, not
      // recall. The accent law (2026-09-29): the whisper's words are the
      // secondary ink, and the orange is the coupon glyph before them.
      expect(rowValue(host)).toBe('Няма');
      expect(
        find(host, 'staff-visit-discount-row-value')?.getAttribute(
          'data-foreground-style',
        ),
      ).toBe('secondary');
      expect(
        find(host, 'staff-visit-discount-row-value')?.hasAttribute(
          'data-weight',
        ),
      ).toBe(false);
      expect(
        row?.querySelector('ui-icon[data-name="nav.disclosure"]'),
      ).not.toBeNull();
      expect(row?.querySelector('[uileading]')).toBeNull();
      expect(row?.getAttribute('aria-label')).toBe(
        'Отстъпка: Няма, Има купон: Рожден ден',
      );
      expect(text(host, 'staff-visit-discount-row-note')).toBe(
        'Има купон: Рожден ден',
      );
      const whisper = find(host, 'staff-visit-discount-row-note');
      expect(whisper?.getAttribute('data-foreground-style')).toBe('secondary');
      expect(whisper?.getAttribute('data-font')).toBe('footnote');
      const whisperGlyph = whisper?.firstElementChild;
      expect(whisperGlyph?.tagName).toBe('UI-ICON');
      expect(whisperGlyph?.getAttribute('data-name')).toBe('promo.coupon');
      expect(whisperGlyph?.getAttribute('data-foreground-style')).toBe('promo');
      expect(whisperGlyph?.getAttribute('aria-hidden')).toBe('true');
      expect(
        host.querySelector('[data-testid="staff-visit-money"] .ui-coupon-card'),
      ).toBeNull();
      expect(text(host, 'staff-visit-total-figure')).toBe('28,00 €');
      expect(host.hasAttribute('data-dirty')).toBe(false);

      openPage(host);
      // A PAGE (owner, 2026-09-17: "adding a discount → push sheet / page"):
      // the shell's ‹ and its own name in the bar, nothing on the bill yet,
      // the dock's ✓ beside the bill it reads. Never a sheet, never a menu.
      expect(onPage(host)).toBe(true);
      expect(fixture.componentInstance.depth()).toBe(1);
      expect(fixture.componentInstance.pageTitle()).toBe('Отстъпка');
      expect(
        host.querySelector('#staff-visit-page-title')?.textContent?.trim(),
      ).toBe('Отстъпка');
      expect(host.querySelector('ui-modal-sheet')).toBeNull();
      expect(applyButton(host)).toBeNull();
      expect(find(host, 'staff-visit-page-done')).not.toBeNull();
      expect(text(host, 'staff-visit-total-figure')).toBe('28,00 €');
      // «Вид», in its own group under the «Приложени» group: no codes to
      // offer and no money role leave one kind, the voucher or coupon —
      // stated, not offered (a pop-up needs options).
      const kindGroup = find(host, 'staff-visit-discount-add-group');
      expect(
        kindGroup?.closest('[data-testid="staff-visit-page"]'),
      ).not.toBeNull();
      expect(kindValue(host)).toBe('Ваучер / Купон');
      expect(find(host, 'staff-visit-discount-kind')).toBeNull();
      // The field a stranger's voucher goes in by, and the client's own
      // coupons as tickets in their frame beneath it.
      expect(
        codeField(host).closest('[data-testid="staff-visit-page"]'),
      ).not.toBeNull();
      expect(find(host, 'staff-visit-discount-scan')).toBeNull();
      expect(offers(host)).toEqual([
        'staff-visit-discount-grant-grant-birthday',
        'staff-visit-discount-grant-grant-loyal',
      ]);
      expect(
        find(host, 'staff-visit-discount-grant-grant-birthday')?.closest(
          '[data-testid="staff-visit-discount-grant-list"]',
        ),
      ).not.toBeNull();
      expect(valueOf(host, 'staff-visit-discount-grant-grant-birthday')).toBe(
        '−20 %',
      );
      expect(detailOf(host, 'staff-visit-discount-grant-grant-birthday')).toBe(
        'само този',
      );
      expect(stateOf(host, 'staff-visit-discount-grant-grant-birthday')).toBe(
        'offer',
      );
      expect(valueOf(host, 'staff-visit-discount-grant-grant-loyal')).toBe(
        '−5 %',
      );
      expect(detailOf(host, 'staff-visit-discount-grant-grant-loyal')).toBe(
        'комбинира се',
      );
      // An offered ticket wears the house pill, decorative — the ticket is
      // the control (revision 3 §3.4), named by the words it prints, the
      // pill's «Използвай» last: no aria-label, nothing hidden (WCAG 2.5.3).
      const pill = find(host, 'staff-visit-discount-grant-grant-loyal-use');
      expect(pill?.tagName).toBe('SPAN');
      expect(pill?.textContent?.trim()).toBe('Използвай');
      expect(pill?.hasAttribute('aria-hidden')).toBe(false);
      expect(
        find(host, 'staff-visit-discount-grant-grant-loyal')?.hasAttribute(
          'aria-label',
        ),
      ).toBe(false);
      expect(pill?.getAttribute('data-button-style')).toBe('borderedProminent');
      expect(
        pill?.closest('[data-testid="staff-visit-discount-grant-grant-loyal"]'),
      ).not.toBeNull();
      expect(
        find(host, 'staff-visit-discount-grant-grant-loyal')?.querySelector(
          '.ui-coupon-card__action',
        ),
      ).toBeNull();

      // «Използвай» applies IN PLACE: the ticket is stamped where it stands,
      // «Премахни» where the call stood, the exclusive one beside it
      // blocked — and the line lands as its ticket in the fold under
      // «Приложени», the row reading it; nothing above «Вид» moves (owner,
      // 2026-09-17). The page stays; the dock's price moves (20% of 28,00 €
      // is 5,60 €), the old one struck.
      click(host, 'staff-visit-discount-grant-grant-birthday');
      expect(onPage(host)).toBe(true);
      expect(offers(host)).toEqual([
        'staff-visit-discount-grant-grant-birthday',
        'staff-visit-discount-grant-grant-loyal',
      ]);
      expect(stateOf(host, 'staff-visit-discount-grant-grant-birthday')).toBe(
        'applied',
      );
      expect(
        find(
          host,
          'staff-visit-discount-grant-grant-birthday-remove',
        )?.textContent?.trim(),
      ).toBe('Премахни');
      expect(stateOf(host, 'staff-visit-discount-grant-grant-loyal')).toBe(
        'blocked',
      );
      const loyal = find(
        host,
        'staff-visit-discount-grant-grant-loyal',
      ) as HTMLButtonElement;
      expect(loyal.disabled).toBe(true);
      expect(
        loyal.querySelector(
          '.ui-coupon-card__badge ui-icon[data-name="booking.blocked"]',
        ),
      ).not.toBeNull();
      // The one word a blocked ticket says, projected where a call would
      // stand — quiet, and the end of its name; the written `uiAction` has
      // no caller.
      expect(loyal.querySelector('.ui-coupon-card__action')).toBeNull();
      expect(
        find(
          host,
          'staff-visit-discount-grant-grant-loyal-blocked',
        )?.textContent?.trim(),
      ).toBe('Не се комбинира');
      expect(
        find(
          host,
          'staff-visit-discount-grant-grant-loyal-blocked',
        )?.hasAttribute('aria-hidden'),
      ).toBe(false);
      expect(loyal.hasAttribute('aria-label')).toBe(false);
      expect(applied(host)).toEqual([
        'staff-visit-discount-grant:grant-birthday',
      ]);
      expect(
        find(host, 'staff-visit-discount-grant:grant-birthday')?.closest(
          '[data-testid="staff-visit-discount-lines"]',
        ),
      ).not.toBeNull();
      expect(text(host, 'staff-visit-discount-lines-value')).toBe(
        'Рожден ден (5,60 €)',
      );
      // The page's own value row, applied: the same ink, the same weight.
      expect(
        find(host, 'staff-visit-discount-lines-value')?.getAttribute(
          'data-foreground-style',
        ),
      ).toBe('primary');
      expect(
        find(host, 'staff-visit-discount-lines-value')?.getAttribute(
          'data-weight',
        ),
      ).toBe('semibold');
      expect(
        find(
          host,
          'staff-visit-discount-add-group',
        )?.previousElementSibling?.getAttribute('data-testid'),
      ).toBe('staff-visit-discount-lines-group');
      expect(text(host, 'staff-visit-total-was')).toBe('28,00 €');
      expect(text(host, 'staff-visit-total-figure')).toBe('22,40 €');
      expect(host.hasAttribute('data-dirty')).toBe(true);

      // Back on the ladder the row reads the ONE line — its name, what it
      // took off — in the primary ink at weight 600 (an applied value is
      // ink, carried by weight: small figures are never tinted), the
      // whisper gone; the line travels with «Запази».
      back();
      expect(page(host)).toBeNull();
      expect(rowValue(host)).toBe('Рожден ден (5,60 €)');
      expect(
        find(host, 'staff-visit-discount-row-value')?.getAttribute(
          'data-foreground-style',
        ),
      ).toBe('primary');
      expect(
        find(host, 'staff-visit-discount-row-value')?.getAttribute(
          'data-weight',
        ),
      ).toBe('semibold');
      expect(
        find(host, 'staff-visit-discount-row')
          ?.getAttribute('aria-label')
          ?.replace(/[\u202f\u00a0]/g, ' '),
      ).toBe('Отстъпка: Рожден ден (5,60 €)');
      expect(find(host, 'staff-visit-discount-row-note')).toBeNull();
      expect(text(host, 'staff-visit-total-figure')).toBe('22,40 €');
      const commits: unknown[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-save');
      expect(commits[0]).toMatchObject({
        discounts: [
          {
            discountSource: DiscountSource.Grant,
            discountGrantId: 'grant-birthday',
            grantId: 'grant-birthday',
            label: 'Рожден ден',
            discountMethod: DiscountMethod.PercentOff,
            discountPercent: 20,
            code: null,
            exclusive: true,
          },
        ],
        vouchers: [],
        tipCents: null,
      });

      // «Премахни» on the card takes it off — the offer is on offer again
      // and its neighbour usable; the row reads «Няма» and whispers again.
      openPage(host);
      click(host, 'staff-visit-discount-grant-grant-birthday-remove');
      expect(stateOf(host, 'staff-visit-discount-grant-grant-birthday')).toBe(
        'offer',
      );
      expect(stateOf(host, 'staff-visit-discount-grant-grant-loyal')).toBe(
        'offer',
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('28,00 €');
      expect(host.hasAttribute('data-dirty')).toBe(false);
      click(host, 'staff-visit-discount-grant-grant-loyal');
      expect(stateOf(host, 'staff-visit-discount-grant-grant-loyal')).toBe(
        'applied',
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('26,60 €');
      click(host, 'staff-visit-discount-grant-grant-loyal-remove');
      expect(text(host, 'staff-visit-total-figure')).toBe('28,00 €');
      back();
      expect(rowValue(host)).toBe('Няма');
      expect(text(host, 'staff-visit-discount-row-note')).toBe(
        'Има купон: Рожден ден',
      );
    });

    it("offers the shop's live codes as tickets under «Промо код» — in the store's order, in place, the rule as the figure — and stacks the stackable", () => {
      const host = renderWith(visit(), { uiPromos: PROMOS });
      openPage(host);
      // The kind in force: the shop's codes, the first on offer where the
      // client holds nothing of their own; the pop-up offers the voucher too.
      expect(kindValue(host)).toBe('Промо код');
      expect(kindsOffered(host, 'promo')).toEqual([
        'staff-visit-discount-kind-promo',
        'staff-visit-discount-kind-coupon',
      ]);
      // NO field for the promo kind — every code is listed — and no search.
      expect(find(host, 'staff-visit-discount-query')).toBeNull();
      expect(find(host, 'staff-visit-discount-code')).toBeNull();
      // The codes as TICKETS, stacked in the DS scroll column, in the
      // store's order, each the offer's RULE — never a bill preview — and
      // whether it stacks.
      const frame = find(host, 'staff-visit-discount-promo-list');
      expect(frame?.tagName.toLowerCase()).toBe('ui-scroll-column');
      expect(offers(host)).toEqual([
        'staff-visit-discount-promo-FIRST10',
        'staff-visit-discount-promo-BEARD5',
        'staff-visit-discount-promo-ALONE20',
      ]);
      const first = find(host, 'staff-visit-discount-promo-FIRST10');
      expect(first?.tagName).toBe('BUTTON');
      // Named by the words it prints — title, figure, code, chip, call —
      // never an aria-label over them (WCAG 2.5.3).
      expect(first?.hasAttribute('aria-label')).toBe(false);
      expect(text(host, 'staff-visit-discount-promo-FIRST10-code')).toBe(
        'FIRST10',
      );
      expect(valueOf(host, 'staff-visit-discount-promo-FIRST10')).toBe('−10 %');
      expect(detailOf(host, 'staff-visit-discount-promo-FIRST10')).toBe(
        'комбинира се',
      );
      expect(valueOf(host, 'staff-visit-discount-promo-BEARD5')).toBe(
        '−5,00 €',
      );
      expect(valueOf(host, 'staff-visit-discount-promo-ALONE20')).toBe('−20 %');
      expect(detailOf(host, 'staff-visit-discount-promo-ALONE20')).toBe(
        'само този',
      );

      // ONE TAP applies a code in place: the ticket is stamped where it
      // stands, the exclusive one beside it blocked, the page stays — the
      // line's ticket in the fold under «Приложени», the row reading it.
      click(host, 'staff-visit-discount-promo-FIRST10');
      expect(onPage(host)).toBe(true);
      expect(stateOf(host, 'staff-visit-discount-promo-FIRST10')).toBe(
        'applied',
      );
      expect(stateOf(host, 'staff-visit-discount-promo-BEARD5')).toBe('offer');
      expect(stateOf(host, 'staff-visit-discount-promo-ALONE20')).toBe(
        'blocked',
      );
      expect(applied(host)).toEqual(['staff-visit-discount-code:FIRST10']);
      expect(text(host, 'staff-visit-discount-lines-value')).toBe(
        'FIRST10 (2,80 €)',
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('25,20 €');
      // A stackable second is one more tap — the fixed sum first, then the
      // percent of what is left: 28,00 − 5,00 = 23,00, then 2,30 — the
      // evaluator's order, read off the price (10% first would be 20,20).
      click(host, 'staff-visit-discount-promo-BEARD5');
      expect(stateOf(host, 'staff-visit-discount-promo-BEARD5')).toBe(
        'applied',
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('20,70 €');
      // The fold holds both, whatever the kind — the fixed sum first, its
      // rule its amount, the percent with what it took off of what was
      // left; the row counts them.
      expect(applied(host)).toEqual([
        'staff-visit-discount-code:BEARD5',
        'staff-visit-discount-code:FIRST10',
      ]);
      expect(valueOf(host, 'staff-visit-discount-code:BEARD5')).toBe('−5,00 €');
      expect(text(host, 'staff-visit-discount-code:BEARD5-code')).toBe(
        'BEARD5',
      );
      expect(find(host, 'staff-visit-discount-code:BEARD5-detail')).toBeNull();
      expect(detailOf(host, 'staff-visit-discount-code:FIRST10')).toBe(
        '−2,30 €',
      );
      expect(text(host, 'staff-visit-discount-lines-value')).toBe(
        '2 отстъпки (7,30 €)',
      );
      // The row counts them, and what they took off together.
      back();
      expect(rowValue(host)).toBe('2 приложени (7,30 €)');
      const commits: unknown[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-save');
      expect(commits).toHaveLength(1);
      expect(
        (
          commits[0] as { discounts: readonly { code: string | null }[] }
        ).discounts
          .map((line) => line.code)
          .sort(),
      ).toEqual(['BEARD5', 'FIRST10']);
    });

    it("stacks what may stack, in the evaluator's order, and blocks what cannot sit beside what is on the bill", () => {
      const host = renderWith(visit(), { uiGrants: GRANTS, uiPromos: PROMOS });
      openPage(host);
      click(host, 'staff-visit-discount-grant-grant-loyal');
      pickKind(host, 'promo');
      click(host, 'staff-visit-discount-promo-BEARD5');
      // The fixed sum comes off first, then 5% of what is left: 28,00 −
      // 5,00 = 23,00, then 1,15 — the evaluator's order, in the price.
      expect(stateOf(host, 'staff-visit-discount-promo-BEARD5')).toBe(
        'applied',
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('21,85 €');
      // An exclusive coupon must be alone: while anything stands it is
      // BLOCKED, muted and inert — never silently clearing the others.
      expect(stateOf(host, 'staff-visit-discount-promo-ALONE20')).toBe(
        'blocked',
      );
      pickKind(host, 'coupon');
      expect(stateOf(host, 'staff-visit-discount-grant-grant-birthday')).toBe(
        'blocked',
      );
      click(host, 'staff-visit-discount-grant-grant-birthday');
      expect(stateOf(host, 'staff-visit-discount-grant-grant-birthday')).toBe(
        'blocked',
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('21,85 €');
      // Take the others off — «Премахни» on each card, where it stands —
      // and the exclusive one is on offer…
      click(host, 'staff-visit-discount-grant-grant-loyal-remove');
      pickKind(host, 'promo');
      click(host, 'staff-visit-discount-promo-BEARD5-remove');
      pickKind(host, 'coupon');
      expect(stateOf(host, 'staff-visit-discount-grant-grant-birthday')).toBe(
        'offer',
      );
      // …applied, it blocks everything else.
      click(host, 'staff-visit-discount-grant-grant-birthday');
      expect(stateOf(host, 'staff-visit-discount-grant-grant-birthday')).toBe(
        'applied',
      );
      expect(stateOf(host, 'staff-visit-discount-grant-grant-loyal')).toBe(
        'blocked',
      );
      pickKind(host, 'promo');
      expect(stateOf(host, 'staff-visit-discount-promo-FIRST10')).toBe(
        'blocked',
      );
      expect(stateOf(host, 'staff-visit-discount-promo-BEARD5')).toBe(
        'blocked',
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('22,40 €');
      back();
      expect(rowValue(host)).toBe('Рожден ден (5,60 €)');
    });

    it('offers the kinds on a pop-up in the «Вид» row — by role and by what is at hand — each bringing its own control in place, and forgets a half-typed entry with the kind', () => {
      const host = renderWith(visit(), {
        uiPromos: PROMOS,
        uiMayDiscount: true,
      });
      openPage(host);
      // «Вид»: the label leads, the VALUE is the trigger — the picker's
      // own as a row's value (A.1: ≙ a menu Picker in a Form row), drawn
      // by the picker standing in the row's trailing slot — on the page's
      // own group.
      const trigger = find(host, 'staff-visit-discount-kind');
      expect(trigger?.tagName).toBe('BUTTON');
      expect(trigger?.closest('li')?.textContent).toContain('Вид');
      expect(
        trigger?.closest('[data-testid="staff-visit-page"]'),
      ).not.toBeNull();
      expect(
        trigger?.closest('ui-choice-menu')?.getAttribute('data-ui-context'),
      ).toBe('listRow');
      expect(trigger?.classList.contains('staff-visit__row-title')).toBe(false);
      expect(
        trigger?.querySelector('ui-icon[data-name="field.popUp"]'),
      ).not.toBeNull();
      expect(trigger?.getAttribute('aria-label')).toBe('Вид: Промо код');
      expect(kindsOffered(host, 'promo')).toEqual([
        'staff-visit-discount-kind-promo',
        'staff-visit-discount-kind-coupon',
        'staff-visit-discount-kind-percent',
        'staff-visit-discount-kind-amount',
      ]);
      // Each kind brings its own control, in place, and nothing else's.
      pickKind(host, 'coupon');
      expect(kindValue(host)).toBe('Ваучер / Купон');
      expect(trigger?.getAttribute('aria-label')).toBe('Вид: Ваучер / Купон');
      expect(find(host, 'staff-visit-discount-query')).toBeNull();
      expect(offers(host)).toEqual([]);
      typeCode(host, 'gift');
      expect(text(host, 'staff-visit-discount-apply')).toBe('Приложи GIFT');
      pickKind(host, 'percent');
      expect(find(host, 'staff-visit-discount-code')).toBeNull();
      expect(find(host, 'staff-visit-discount-percent-slider')).not.toBeNull();
      // The half-typed code did not follow; the dock is the ✓ again.
      expect(applyButton(host)).toBeNull();
      expect(find(host, 'staff-visit-page-done')).not.toBeNull();
      pickKind(host, 'coupon');
      expect(codeField(host).value).toBe('');
      // Back at the root and in again, the default stands: the shop's codes.
      back();
      openPage(host);
      expect(kindValue(host)).toBe('Промо код');
    });

    it('takes a typed code under «Ваучер / Купон»: «Приложи» asks from the dock, the verdict lands under the field, and a hit becomes a ticket at the top of the page', () => {
      const host = renderWith();
      const asked: string[] = [];
      fixture.componentInstance.promoCodeEntered.subscribe((c) =>
        asked.push(c),
      );
      // No coupon held, no codes given: the row whispers nothing, and the
      // page has the one kind, its field there at once.
      expect(find(host, 'staff-visit-discount-row-note')).toBeNull();
      openPage(host);
      expect(kindValue(host)).toBe('Ваучер / Купон');
      const field = codeField(host);
      expect(field.getAttribute('placeholder')).toBe('напр. GIFT2025');
      // The DS code field in the form field's dress, on the page under the
      // kind that names it — no row, no label, no hint.
      const codeHost = field.closest('ui-code-field');
      expect(codeHost?.getAttribute('data-appearance')).toBe('bordered');
      expect(codeHost?.getAttribute('data-control-size')).toBe('large');
      expect(field.closest('li')).toBeNull();
      expect(
        find(host, 'staff-visit-discount-code-block')?.querySelector('label'),
      ).toBeNull();
      // Nothing typed: the dock keeps its ✓ and nothing is asked.
      expect(applyButton(host)).toBeNull();
      expect(find(host, 'staff-visit-page-done')).not.toBeNull();
      // Typed: the promise reads the code, normalised, IN THE DOCK — the
      // main sheet's toolbar (owner, 2026-09-17); still nothing asked.
      typeCode(host, ' nope1234 ');
      expect(asked).toEqual([]);
      expect(text(host, 'staff-visit-discount-apply')).toBe('Приложи NOPE1234');
      expect(
        find(host, 'staff-visit-discount-apply')?.closest('.staff-visit__dock'),
      ).not.toBeNull();
      expect(find(host, 'staff-visit-page-done')).toBeNull();
      // «Приложи» asks, and waits for the answer — and says so.
      apply(host);
      expect(asked).toEqual(['NOPE1234']);
      expect(text(host, 'staff-visit-discount-code-note')).toBe('Проверявам…');
      expect(text(host, 'staff-visit-discount-apply')).toBe('Проверявам…');
      // …and the dock's button turns its ring while it waits (owner,
      // 2026-09-17: "add a spinner so you instantly know what is happening").
      expect(applyButton(host)?.getAttribute('data-state')).toBe('loading');
      expect(applyButton(host)?.getAttribute('aria-busy')).toBe('true');
      expect(
        applyButton(host)?.querySelector(
          '.ui-button__progress ui-progress-view',
        ),
      ).not.toBeNull();
      expect(applyButton(host)?.disabled).toBe(true);
      // A stale answer, to another code, changes nothing…
      answer({ code: 'OTHER', promo: null, voucher: null, refusal: null });
      expect(text(host, 'staff-visit-discount-code-note')).toBe('Проверявам…');
      // …and a refusal keeps the code and the ring, says why, and offers to
      // ask again.
      answer({ code: 'NOPE1234', promo: null, voucher: null, refusal: null });
      expect(text(host, 'staff-visit-discount-code-note')).toBe(
        'Няма такъв код.',
      );
      expect(
        find(host, 'staff-visit-discount-code-note')?.getAttribute('role'),
      ).toBe('alert');
      expect(codeField(host).getAttribute('aria-invalid')).toBe('true');
      expect(codeField(host).value).toBe('NOPE1234');
      expect(text(host, 'staff-visit-discount-apply')).toBe('Приложи NOPE1234');
      expect(applyButton(host)?.disabled).toBe(false);

      // A hit: the ticket lands in the fold under «Приложени» and the row
      // reads it, the field empties for the next, the page STAYS (owner,
      // 2026-09-17: "applied discounts should live in the push sheet"),
      // the dock is the ✓ again.
      askCode(host, 'first10');
      answer(
        promo('FIRST10', 'Първо посещение', {
          discountMethod: DiscountMethod.PercentOff,
          discountPercent: 10,
        }),
      );
      expect(onPage(host)).toBe(true);
      expect(applied(host)).toEqual(['staff-visit-discount-code:FIRST10']);
      expect(text(host, 'staff-visit-discount-lines-value')).toBe(
        'FIRST10 (2,80 €)',
      );
      expect(text(host, 'staff-visit-discount-code:FIRST10-code')).toBe(
        'FIRST10',
      );
      expect(valueOf(host, 'staff-visit-discount-code:FIRST10')).toBe('−10 %');
      expect(detailOf(host, 'staff-visit-discount-code:FIRST10')).toBe(
        '−2,80 €',
      );
      expect(codeField(host).value).toBe('');
      expect(find(host, 'staff-visit-discount-code-note')).toBeNull();
      expect(applyButton(host)).toBeNull();
      expect(text(host, 'staff-visit-total-figure')).toBe('25,20 €');
      // A code already on the bill is not asked about again.
      const before = asked.length;
      askCode(host, 'FIRST10');
      expect(asked.length).toBe(before);
      expect(text(host, 'staff-visit-discount-code-note')).toBe(
        'Вече е добавен.',
      );
      // Back on the ladder the row reads the code and what it took off;
      // in again, nothing is being said or typed.
      back();
      expect(rowValue(host)).toBe('FIRST10 (2,80 €)');
      openPage(host);
      expect(codeField(host).value).toBe('');
      expect(find(host, 'staff-visit-discount-code-note')).toBeNull();
    });

    it('takes a voucher through the field, covers what the discounts leave, and says what it has left — a ticket on the page, a line on the row', () => {
      const host = renderWith();
      openPage(host);
      askCode(host, 'first10');
      answer(
        promo('FIRST10', 'Първо посещение', {
          discountMethod: DiscountMethod.PercentOff,
          discountPercent: 10,
        }),
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('25,20 €');

      askCode(host, 'gift2025');
      answer({
        code: 'GIFT2025',
        promo: null,
        voucher: {
          voucherId: 'v1',
          code: 'GIFT2025',
          availableCents: cents(1000),
        },
        refusal: null,
      });
      expect(onPage(host)).toBe(true);
      expect(applied(host)).toEqual([
        'staff-visit-discount-code:FIRST10',
        'staff-visit-voucher-v1',
      ]);
      const line = find(host, 'staff-visit-voucher-v1');
      expect(line?.tagName).toBe('ARTICLE');
      expect(line?.textContent).toContain('Ваучер');
      // A voucher's ticket wears the gift, its code beside what it covers,
      // and what it still holds in the chip.
      expect(
        line?.querySelector(
          '.ui-coupon-card__glyph ui-icon[data-name="promo.voucher"]',
        ),
      ).not.toBeNull();
      expect(stateOf(host, 'staff-visit-voucher-v1')).toBe('applied');
      expect(text(host, 'staff-visit-voucher-v1-code')).toBe('GIFT2025');
      expect(valueOf(host, 'staff-visit-voucher-v1')).toBe('−10,00 €');
      expect(detailOf(host, 'staff-visit-voucher-v1')).toBe('остават 0,00 €');
      expect(
        line?.getAttribute('aria-label')?.replace(/[\u202f\u00a0]/g, ' '),
      ).toBe('Ваучер, GIFT2025, −10,00 €, остават 0,00 €');
      expect(text(host, 'staff-visit-remove-voucher-v1')).toBe('Премахни');
      // The voucher PAYS: the price stays 25,20 €, the counter takes 15,20 €.
      expect(text(host, 'staff-visit-total-figure')).toBe('15,20 €');
      // The field emptied with the hit, ready for the next.
      expect(codeField(host).value).toBe('');

      // A second voucher covers only what is left, and says so.
      askCode(host, 'GIFT99');
      answer({
        code: 'GIFT99',
        promo: null,
        voucher: {
          voucherId: 'v2',
          code: 'GIFT99',
          availableCents: cents(5000),
        },
        refusal: null,
      });
      expect(valueOf(host, 'staff-visit-voucher-v2')).toBe('−15,20 €');
      expect(text(host, 'staff-visit-voucher-v2-code')).toBe('GIFT99');
      expect(detailOf(host, 'staff-visit-voucher-v2')).toBe('остават 34,80 €');
      expect(text(host, 'staff-visit-total-figure')).toBe('0,00 €');

      // With the bill paid, a third has nothing to cover — refused, under
      // the field, the page staying to say so.
      askCode(host, 'GIFT5');
      answer({
        code: 'GIFT5',
        promo: null,
        voucher: { voucherId: 'v3', code: 'GIFT5', availableCents: cents(500) },
        refusal: null,
      });
      expect(text(host, 'staff-visit-discount-code-note')).toBe(
        'Няма какво да покрие.',
      );
      expect(find(host, 'staff-visit-voucher-v3')).toBeNull();
      expect(onPage(host)).toBe(true);

      // The row counts every line — the discount and the vouchers — and
      // what they took off together.
      back();
      expect(rowValue(host)).toBe('3 приложени (28,00 €)');
      const commits: unknown[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-save');
      expect(commits[0]).toMatchObject({
        discounts: [{ discountSource: DiscountSource.Code, code: 'FIRST10' }],
        vouchers: [
          { voucherId: 'v1', code: 'GIFT2025' },
          { voucherId: 'v2', code: 'GIFT99' },
        ],
      });

      // Taken off by the ticket's «Премахни», the money is no longer counted.
      openPage(host);
      click(host, 'staff-visit-remove-voucher-v1');
      expect(find(host, 'staff-visit-voucher-v1')).toBeNull();
      expect(valueOf(host, 'staff-visit-voucher-v2')).toBe('−25,20 €');
    });

    it('says why a voucher will not take — spent, expired, void', () => {
      const host = renderWith();
      openPage(host);
      const voucher = {
        voucherId: 'v',
        code: 'EMPTY001',
        availableCents: cents(0),
      };
      for (const [refusal, note] of [
        [VoucherRefusal.Empty, 'Ваучерът е изчерпан.'],
        [VoucherRefusal.Expired, 'Ваучерът е изтекъл.'],
        [VoucherRefusal.Void, 'Ваучерът е анулиран.'],
      ] as const) {
        askCode(host, 'EMPTY001');
        answer({ code: 'EMPTY001', promo: null, voucher, refusal });
        expect(text(host, 'staff-visit-discount-code-note')).toBe(note);
        expect(find(host, 'staff-visit-voucher-v')).toBeNull();
        expect(onPage(host)).toBe(true);
      }
    });

    it("reads a voucher with the camera where the engine has one — the scanner in the page's place, and back with the code, asked at once", () => {
      // This engine has neither a detector nor a camera: no scan glyph, and
      // typing is the way (HIG: never offer a control that cannot work).
      const bare = renderWith();
      openPage(bare);
      expect(find(bare, 'staff-visit-discount-scan')).toBeNull();
      back();

      // Told the camera can read a code, the field gets its scan glyph.
      const host = renderWith(visit(), { uiScan: true });
      openPage(host);
      const asked: string[] = [];
      fixture.componentInstance.promoCodeEntered.subscribe((c) =>
        asked.push(c),
      );
      const scan = find(host, 'staff-visit-discount-scan');
      expect(scan?.tagName).toBe('BUTTON');
      expect(nameOf(scan)).toBe('Сканирай');
      expect(
        scan?.querySelector('ui-icon[data-name="action.scan"]'),
      ).not.toBeNull();
      // The glyph lives INSIDE the field's frame, after the input.
      expect(
        scan
          ?.closest('ui-code-field')
          ?.querySelector('[data-testid="staff-visit-discount-code"]'),
      ).not.toBeNull();
      expect(scan?.closest('.ui-code-field__frame')).not.toBeNull();

      // The scanner takes the page's place — its own title, the shell's ‹,
      // the camera, and «Въведи на ръка» in the dock: nothing to confirm,
      // nothing to apply.
      click(host, 'staff-visit-discount-scan');
      expect(
        find(host, 'staff-visit-page')?.getAttribute('data-visit-page'),
      ).toBe('scan');
      expect(fixture.componentInstance.pageTitle()).toBe('Сканирай код');
      expect(fixture.componentInstance.depth()).toBe(1);
      expect(find(host, 'staff-visit-scanner')).not.toBeNull();
      expect(text(host, 'staff-visit-scan-type')).toBe('Въведи на ръка');
      expect(find(host, 'staff-visit-page-done')).toBeNull();
      expect(applyButton(host)).toBeNull();
      // «Въведи на ръка» is the discount page again, its field, with
      // nothing lost or asked.
      click(host, 'staff-visit-scan-type');
      expect(onPage(host)).toBe(true);
      expect(kindValue(host)).toBe('Ваучер / Купон');
      expect(codeField(host).value).toBe('');
      expect(asked).toEqual([]);

      // The camera reads a code: back to the field with it, normalised, and
      // asked at once — the same road a typed code takes from here.
      click(host, 'staff-visit-discount-scan');
      const scanner = fixture.debugElement.query(By.directive(UiCodeScanner))
        .componentInstance as UiCodeScanner;
      scanner.uiDetected.emit(' gift2025 ');
      fixture.detectChanges();
      expect(onPage(host)).toBe(true);
      expect(codeField(host).value).toBe('GIFT2025');
      expect(asked).toEqual(['GIFT2025']);
      expect(text(host, 'staff-visit-discount-code-note')).toBe('Проверявам…');
      answer({
        code: 'GIFT2025',
        promo: null,
        voucher: {
          voucherId: 'v1',
          code: 'GIFT2025',
          availableCents: cents(1000),
        },
        refusal: null,
      });
      // The hit lands the ticket and stays on the page, as a typed hit does.
      expect(find(host, 'staff-visit-voucher-v1')).not.toBeNull();
      expect(onPage(host)).toBe(true);
      expect(codeField(host).value).toBe('');
      expect(text(host, 'staff-visit-total-figure')).toBe('18,00 €');
    });

    it('keeps the percent and the sum for whoever handles the money — each a figure written large over a ruler, snapped to the bill past it, kept from the dock', () => {
      const host = renderWith(visit(), { uiMayDiscount: true });
      openPage(host);
      expect(kindsOffered(host, 'coupon')).toEqual([
        'staff-visit-discount-kind-coupon',
        'staff-visit-discount-kind-percent',
        'staff-visit-discount-kind-amount',
      ]);
      const marksOf = (testId: string) =>
        [
          ...(find(host, testId)
            ?.closest('ui-slider')
            ?.querySelectorAll('.ui-slider__marks .ui-mark-scale__mark') ?? []),
        ].map((node) =>
          node.textContent?.trim().replace(/[\u202f\u00a0]/g, ' '),
        );

      // THE PERCENT: the figure on a muted «0» with «%» beside it and no
      // stepper, and the ruler — a native range in five-percent steps, its
      // ticks lit, the quarters named. Nothing drafted: the dock's ✓.
      pickKind(host, 'percent');
      const percent = find(
        host,
        'staff-visit-discount-percent',
      ) as HTMLInputElement;
      expect(percent.closest('ui-amount-field')).not.toBeNull();
      expect(percent.getAttribute('placeholder')).toBe('0');
      expect(percent.getAttribute('inputmode')).toBe('numeric');
      expect(percent.value).toBe('');
      expect(find(host, 'staff-visit-discount-percent-increase')).toBeNull();
      expect(find(host, 'staff-visit-discount-figure-note')).toBeNull();
      expect(find(host, 'staff-visit-total-was')).toBeNull();
      expect(text(host, 'staff-visit-total-figure')).toBe('28,00 €');
      const slider = find(
        host,
        'staff-visit-discount-percent-slider',
      ) as HTMLInputElement;
      expect(slider.type).toBe('range');
      expect(slider.min).toBe('0');
      expect(slider.max).toBe('100');
      expect(slider.step).toBe('5');
      expect(slider.value).toBe('0');
      expect(marksOf('staff-visit-discount-percent-slider')).toEqual([
        '0 %',
        '25 %',
        '50 %',
        '75 %',
        '100 %',
      ]);
      expect(
        slider
          .closest('ui-slider')
          ?.querySelectorAll('.ui-slider__ticks .ui-slider__tick'),
      ).toHaveLength(42);
      expect(applyButton(host)).toBeNull();
      expect(find(host, 'staff-visit-page-done')).not.toBeNull();

      // A move of the thumb drafts: the figure follows it, and the dock's
      // price previews what it would do — struck, the new one beside it
      // (15% of 28,00 € is 4,20 €) — before anything is kept, and the
      // dock promises «Приложи −15 %».
      slide(host, 'staff-visit-discount-percent-slider', '15');
      expect(percent.value).toBe('15');
      expect(text(host, 'staff-visit-total-was')).toBe('28,00 €');
      expect(find(host, 'staff-visit-total-was')?.tagName).toBe('S');
      expect(text(host, 'staff-visit-total-figure')).toBe('23,80 €');
      expect(
        slider.getAttribute('aria-valuetext')?.replace(/[\u202f\u00a0]/g, ' '),
      ).toBe('−15 % · 23,80 €');
      expect(text(host, 'staff-visit-discount-apply')).toBe('Приложи −15 %');
      expect(find(host, 'staff-visit-page-done')).toBeNull();
      // Return in the figure keeps it, as the dock's button would; the
      // engine's late `change` does not redraft what was just kept. The
      // line is a TICKET in the fold under «Приложени»: «Отстъпка» over
      // its rule, the percent's glyph, what it took off in the chip. The
      // page stays; the figure and the thumb hold the line.
      percent.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
      percent.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(onPage(host)).toBe(true);
      expect(applied(host)).toEqual(['staff-visit-discount-manual']);
      const manual = find(host, 'staff-visit-discount-manual');
      expect(manual?.tagName).toBe('ARTICLE');
      expect(manual?.textContent).toContain('Отстъпка');
      expect(valueOf(host, 'staff-visit-discount-manual')).toBe('−15 %');
      expect(find(host, 'staff-visit-discount-manual-code')).toBeNull();
      expect(detailOf(host, 'staff-visit-discount-manual')).toBe('−4,20 €');
      expect(
        manual?.querySelector(
          '.ui-coupon-card__glyph ui-icon[data-name="promo.percent"]',
        ),
      ).not.toBeNull();
      expect(text(host, 'staff-visit-total-was')).toBe('28,00 €');
      expect(text(host, 'staff-visit-total-figure')).toBe('23,80 €');
      expect(applyButton(host)).toBeNull();
      expect(percent.value).toBe('15');
      expect(slider.value).toBe('15');

      // Typed past a hundred: snapped to a hundred AS IT IS TYPED — the
      // figure, the thumb, the promise and the price all read the whole
      // bill; nothing to refuse.
      typeFigure(percent, '140');
      expect(percent.value).toBe('100');
      expect(slider.value).toBe('100');
      expect(find(host, 'staff-visit-discount-figure-note')).toBeNull();
      expect(text(host, 'staff-visit-discount-apply')).toBe('Приложи −100 %');
      expect(applyButton(host)?.disabled).toBe(false);
      expect(text(host, 'staff-visit-total-figure')).toBe('0,00 €');
      // The floor promises nothing; the applied line still stands, and the
      // price says so.
      slide(host, 'staff-visit-discount-percent-slider', '0');
      expect(percent.value).toBe('0');
      expect(applyButton(host)).toBeNull();
      expect(find(host, 'staff-visit-discount-manual')).not.toBeNull();
      expect(text(host, 'staff-visit-total-figure')).toBe('23,80 €');

      // THE SUM, the same instrument: «0,00 €», the ruler from nothing to
      // the bill in half-euro steps, its ends named.
      pickKind(host, 'amount');
      const amount = find(
        host,
        'staff-visit-discount-amount',
      ) as HTMLInputElement;
      expect(amount.closest('ui-amount-field')).not.toBeNull();
      expect(amount.getAttribute('placeholder')).toBe('0,00');
      expect(find(host, 'staff-visit-discount-amount-increase')).toBeNull();
      expect(
        amount
          .closest('ui-amount-field')
          ?.querySelector('.ui-amount-field__line .ui-amount-field__unit')
          ?.textContent?.trim(),
      ).toBe('€');
      const sum = find(
        host,
        'staff-visit-discount-amount-slider',
      ) as HTMLInputElement;
      expect(sum.max).toBe('2800');
      expect(sum.step).toBe('50');
      expect(marksOf('staff-visit-discount-amount-slider')).toEqual([
        '0,00 €',
        '28,00 €',
      ]);
      expect(applyButton(host)).toBeNull();
      slide(host, 'staff-visit-discount-amount-slider', '500');
      expect(amount.value).toBe('5,00');
      // The price previews the sum in the percent's place — one manual line.
      expect(text(host, 'staff-visit-total-was')).toBe('28,00 €');
      expect(text(host, 'staff-visit-total-figure')).toBe('23,00 €');
      expect(text(host, 'staff-visit-discount-apply')).toBe('Приложи −5,00 €');
      // Past the bill, typed: snapped to the bill as it is typed.
      typeFigure(amount, '40');
      expect(amount.value).toBe('28,00');
      expect(sum.value).toBe('2800');
      expect(text(host, 'staff-visit-discount-apply')).toBe('Приложи −28,00 €');
      expect(text(host, 'staff-visit-total-figure')).toBe('0,00 €');
      typeFigure(amount, '5');
      expect(text(host, 'staff-visit-discount-apply')).toBe('Приложи −5,00 €');
      apply(host);
      // One manual line, corrected rather than piled on — a sum's ticket
      // wears the price tag and no chip (its amount IS the rule); the page
      // stays, the field and the thumb hold the kept figure.
      expect(onPage(host)).toBe(true);
      expect(applied(host)).toEqual(['staff-visit-discount-manual']);
      expect(valueOf(host, 'staff-visit-discount-manual')).toBe('−5,00 €');
      expect(find(host, 'staff-visit-discount-manual-detail')).toBeNull();
      expect(text(host, 'staff-visit-total-was')).toBe('28,00 €');
      expect(text(host, 'staff-visit-total-figure')).toBe('23,00 €');
      expect(
        find(host, 'staff-visit-discount-manual')?.querySelector(
          '.ui-coupon-card__glyph ui-icon[data-name="promo.sum"]',
        ),
      ).not.toBeNull();
      expect(amount.value).toBe('5,00');
      expect(sum.value).toBe('500');

      // A percent REPLACES the sum; the row names the line by its rule.
      pickKind(host, 'percent');
      slide(host, 'staff-visit-discount-percent-slider', '10');
      apply(host);
      expect(valueOf(host, 'staff-visit-discount-manual')).toBe('−10 %');
      expect(detailOf(host, 'staff-visit-discount-manual')).toBe('−2,80 €');
      back();
      expect(rowValue(host)).toBe('−10 % (2,80 €)');
      expect(text(host, 'staff-visit-total-was')).toBe('28,00 €');
      expect(text(host, 'staff-visit-total-figure')).toBe('25,20 €');
      const commits: unknown[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-save');
      expect(commits[0]).toMatchObject({
        discounts: [
          {
            discountSource: DiscountSource.Manual,
            discountMethod: DiscountMethod.PercentOff,
            discountPercent: 10,
            grantId: null,
            code: null,
          },
        ],
      });
    });

    it('previews what «Приложи» will do: an exclusive line gives way to a typed figure (BUG-3)', () => {
      const host = renderWith(
        visit({
          discounts: [
            {
              discountSource: DiscountSource.Code,
              discountCode: VoucherCode.of('ALONE20'),
              label: 'Само аз',
              discountMethod: DiscountMethod.PercentOff,
              discountPercent: 20,
              grantId: null,
              code: VoucherCode.of('ALONE20'),
              exclusive: true,
            },
          ],
        }),
        { uiMayDiscount: true },
      );
      openPage(host);
      expect(text(host, 'staff-visit-total-figure')).toBe('22,40 €');
      pickKind(host, 'percent');
      slide(host, 'staff-visit-discount-percent-slider', '10');
      // 10 % of 28,00 € alone, not 10 % on top of the 20 %.
      expect(text(host, 'staff-visit-total-figure')).toBe('25,20 €');
      click(host, 'staff-visit-discount-apply');
      expect(applied(host)).toEqual(['staff-visit-discount-manual']);
      expect(text(host, 'staff-visit-total-figure')).toBe('25,20 €');
    });

    it('keeps previewing past a stored line that does not read, as the bill does', () => {
      const host = renderWith(
        visit({
          discounts: [
            {
              discountSource: DiscountSource.Code,
              discountCode: VoucherCode.of('BROKEN'),
              label: 'Счупена',
              discountMethod: DiscountMethod.PercentOff,
              discountPercent: 101,
              grantId: null,
              code: VoucherCode.of('BROKEN'),
              exclusive: false,
            },
          ],
        }),
        { uiMayDiscount: true },
      );
      openPage(host);
      expect(text(host, 'staff-visit-total-figure')).toBe('28,00 €');
      pickKind(host, 'percent');
      slide(host, 'staff-visit-discount-percent-slider', '10');
      expect(text(host, 'staff-visit-total-figure')).toBe('25,20 €');
    });

    it('reads saved lines back — on the row as one line, on the page as tickets under «Приложени» — and withholds the money from a draft and a visit that is gone', () => {
      const saved = renderWith(
        visit({
          discounts: [
            {
              discountSource: DiscountSource.Code,
              discountCode: VoucherCode.of('FIRST10'),
              label: 'Първо посещение',
              discountMethod: DiscountMethod.PercentOff,
              discountPercent: 10,
              grantId: null,
              code: VoucherCode.of('FIRST10'),
              exclusive: false,
            },
          ],
          vouchers: [
            {
              voucherId: GiftVoucherId.of('v1'),
              code: VoucherCode.of('GIFT2025'),
              availableCents: cents(1000),
            },
          ],
        }),
      );
      expect(rowValue(saved)).toBe('2 приложени (12,80 €)');
      expect(text(saved, 'staff-visit-total-figure')).toBe('15,20 €');
      expect(saved.hasAttribute('data-dirty')).toBe(false);
      expect(find(saved, 'staff-visit-save')).toBeNull();
      openPage(saved);
      expect(applied(saved)).toEqual([
        'staff-visit-discount-code:FIRST10',
        'staff-visit-voucher-v1',
      ]);
      expect(valueOf(saved, 'staff-visit-discount-code:FIRST10')).toBe('−10 %');
      expect(detailOf(saved, 'staff-visit-discount-code:FIRST10')).toBe(
        '−2,80 €',
      );
      expect(valueOf(saved, 'staff-visit-voucher-v1')).toBe('−10,00 €');
      // The page offers nothing of what is on the bill — nothing to offer here.
      expect(offers(saved)).toEqual([]);
      back();

      expect(
        find(
          renderWith(visit({ appointmentId: null, rowId: 'new-1' })),
          'staff-visit-discount-row',
        ),
      ).toBeNull();
      expect(
        find(
          renderWith(
            visit({
              bookingStatus: BookingStatus.Cancelled,
              statusLabel: 'Отказан',
            }),
          ),
          'staff-visit-discount-row',
        ),
      ).toBeNull();
    });

    it('keeps the whole bill on one row above «Вид», whatever the kind — folded, and unfolding every line as its ticket', () => {
      const host = renderWith(visit(), {
        uiPromos: PROMOS,
        uiMayDiscount: true,
      });
      openPage(host);
      // The row: A GROUP OF ITS OWN above the «Вид» group (owner: "grouping
      // them doesn't seem right as an Apple HIG guide" — what is applied
      // is content, «Вид» and its door the form) — «Няма» on a clean bill
      // — and asleep: nothing to unfold. Its chevron is the tip row's, not
      // a page's «›». The row and its fold are the DS disclosure group
      // (≙ `DisclosureGroup(isExpanded:)`, A.14): the label row takes the
      // test id, the folded content `<id>-content`.
      const group = find(host, 'staff-visit-discount-lines-group');
      const row = find(
        host,
        'staff-visit-discount-lines-row',
      ) as HTMLButtonElement;
      expect(row.tagName).toBe('BUTTON');
      expect(row.closest('ui-disclosure-group')).not.toBeNull();
      expect(group?.classList.contains('ui-list-group')).toBe(true);
      expect(group?.children.length).toBe(1);
      expect(group?.children[0]?.contains(row)).toBe(true);
      expect(group?.nextElementSibling?.getAttribute('data-testid')).toBe(
        'staff-visit-discount-add-group',
      );
      expect(
        find(host, 'staff-visit-discount-add-group')?.children.length,
      ).toBe(1);
      expect(
        find(host, 'staff-visit-discount-add-group')?.contains(
          find(host, 'staff-visit-discount-kind'),
        ),
      ).toBe(true);
      expect(text(host, 'staff-visit-discount-lines-value')).toBe('Няма');
      expect(row.disabled).toBe(true);
      expect(row.getAttribute('aria-expanded')).toBe('false');
      // Named by what it shows: the label, then the value it comes to.
      expect(row.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'Приложени Няма',
      );
      expect(
        row.querySelector('ui-icon[data-name="field.expand"]'),
      ).not.toBeNull();
      expect(
        row.querySelector('ui-icon[data-name="nav.disclosure"]'),
      ).toBeNull();
      expect(
        find(host, 'staff-visit-discount-lines-row-content')?.hasAttribute(
          'inert',
        ),
      ).toBe(true);
      expect(applied(host)).toEqual([]);
      // Right under the page's head (the DS headline since 2026-09-24).
      expect(group?.previousElementSibling?.tagName).toBe('UI-SHEET-HEADLINE');
      expect(
        group?.previousElementSibling?.querySelector('#staff-visit-page-title'),
      ).not.toBeNull();

      // Two lines by two doors — a code from the frame, a percent from the
      // dial: 28,00 − 5,00 = 23,00, then 10% of that, 2,30. The row reads
      // them — "2 отстъпки", the label already says applied — and the
      // group is still the one row: nothing above «Вид» is added, and no
      // ticket stands under the field or the dial: the fold is the one
      // home.
      click(host, 'staff-visit-discount-promo-BEARD5');
      expect(text(host, 'staff-visit-discount-lines-value')).toBe(
        'BEARD5 (5,00 €)',
      );
      expect(row.disabled).toBe(false);
      expect(row.getAttribute('aria-expanded')).toBe('false');
      pickKind(host, 'percent');
      slide(host, 'staff-visit-discount-percent-slider', '10');
      apply(host);
      expect(text(host, 'staff-visit-discount-lines-value')).toBe(
        '2 отстъпки (7,30 €)',
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('20,70 €');
      expect(group?.children.length).toBe(1);
      expect(
        host.querySelectorAll('[data-testid="staff-visit-discount-manual"]')
          .length,
      ).toBe(1);
      expect(
        find(host, 'staff-visit-discount-manual')?.closest(
          '[data-testid="staff-visit-discount-lines"]',
        ),
      ).not.toBeNull();
      // On the sum's door the row is the one sign of both, still folded.
      pickKind(host, 'amount');
      expect(
        find(host, 'staff-visit-discount-lines-row-content')?.hasAttribute(
          'inert',
        ),
      ).toBe(true);
      expect(text(host, 'staff-visit-discount-lines-value')).toBe(
        '2 отстъпки (7,30 €)',
      );

      // The tap unfolds THE TICKETS in the row's own segment (owner: "if
      // shown expanded I expect the coupon card, not just list rows"):
      // every line as its card, in the evaluator's order — the code's rule
      // its amount, the percent with what it took off of what was left —
      // «Премахни» on each; no list of rows.
      click(host, 'staff-visit-discount-lines-row');
      expect(row.getAttribute('aria-expanded')).toBe('true');
      const section = find(host, 'staff-visit-discount-lines');
      const content = find(host, 'staff-visit-discount-lines-row-content');
      expect(content?.hasAttribute('inert')).toBe(false);
      expect(content?.contains(section ?? null)).toBe(true);
      expect(section?.closest('ui-disclosure-group')).toBe(
        row.closest('ui-disclosure-group'),
      );
      expect(
        row.closest('ui-disclosure-group')?.hasAttribute('data-expanded'),
      ).toBe(true);
      // The value steps aside while the tickets show (R24: this sheet's
      // own class on its own span), and comes back as the group folds.
      expect(
        find(host, 'staff-visit-discount-lines-value')?.classList.contains(
          'staff-visit__fold-value--gone',
        ),
      ).toBe(true);
      expect(applied(host)).toEqual([
        'staff-visit-discount-code:BEARD5',
        'staff-visit-discount-manual',
      ]);
      expect(section?.querySelector('.ui-list-group, .ui-list-row')).toBeNull();
      expect(find(host, 'staff-visit-discount-code:BEARD5')?.tagName).toBe(
        'ARTICLE',
      );
      expect(valueOf(host, 'staff-visit-discount-code:BEARD5')).toBe('−5,00 €');
      expect(text(host, 'staff-visit-discount-code:BEARD5-code')).toBe(
        'BEARD5',
      );
      expect(valueOf(host, 'staff-visit-discount-manual')).toBe('−10 %');
      expect(detailOf(host, 'staff-visit-discount-manual')).toBe('−2,30 €');
      expect(text(host, 'staff-visit-remove-discount-manual')).toBe('Премахни');

      // «Премахни» on a ticket takes the line off wherever it came from:
      // the figure goes and the row reads what is left; the code's ticket
      // torn, the row is «Няма» again and FOLDS ITSELF — nothing to hold
      // open — and the card in the frame is on offer.
      click(host, 'staff-visit-remove-discount-manual');
      expect(applied(host)).toEqual(['staff-visit-discount-code:BEARD5']);
      expect(text(host, 'staff-visit-discount-lines-value')).toBe(
        'BEARD5 (5,00 €)',
      );
      expect(text(host, 'staff-visit-total-figure')).toBe('23,00 €');
      expect(row.getAttribute('aria-expanded')).toBe('true');
      click(host, 'staff-visit-remove-discount-code:BEARD5');
      expect(applied(host)).toEqual([]);
      expect(text(host, 'staff-visit-discount-lines-value')).toBe('Няма');
      expect(row.disabled).toBe(true);
      expect(row.getAttribute('aria-expanded')).toBe('false');
      expect(
        find(host, 'staff-visit-discount-lines-row-content')?.hasAttribute(
          'inert',
        ),
      ).toBe(true);
      pickKind(host, 'promo');
      expect(stateOf(host, 'staff-visit-discount-promo-BEARD5')).toBe('offer');
      // A line applied after that finds the row folded — it opens on the
      // tap, never on its own; leaving the page folds it, and the root row
      // reads the same bill.
      click(host, 'staff-visit-discount-promo-BEARD5');
      expect(row.getAttribute('aria-expanded')).toBe('false');
      click(host, 'staff-visit-discount-lines-row');
      expect(row.getAttribute('aria-expanded')).toBe('true');
      back();
      expect(rowValue(host)).toBe('BEARD5 (5,00 €)');
      openPage(host);
      expect(
        find(host, 'staff-visit-discount-lines-row-content')?.hasAttribute(
          'inert',
        ),
      ).toBe(true);
      expect(text(host, 'staff-visit-discount-lines-value')).toBe(
        'BEARD5 (5,00 €)',
      );
    });
  });

  describe('the duration field', () => {
    const type = (host: HTMLElement, value: string) => {
      const input = find(host, 'staff-visit-duration') as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      return input;
    };

    it('takes a duration the old ladder could not offer', () => {
      const host = render();
      // 95 is nowhere near the catalogue's 45-minute span, so no rung held it.
      expect(type(host, '95').value).toBe('95');
      expect(text(host, 'staff-visit-frame-summary')).toContain('11:35');
    });

    it('snaps a typed value onto the five-minute grain', () => {
      const host = render();
      // 47 is not a time this grid can draw; 45 is the nearest that is.
      expect(type(host, '47').value).toBe('45');
    });

    it('refuses to shrink a visit below the floor', () => {
      const host = render();
      // Not a two-minute booking — a typo. Pulled onto the floor rather than
      // written through.
      expect(type(host, '2').value).toBe('5');
    });

    it('leaves the visit alone when the field is cleared', () => {
      const host = render();
      // Clearing and tabbing away is a no-op, never a zero-minute visit.
      expect(type(host, '').value).toBe('45');
    });

    it('lets the services drive the length: a change to them drops a typed one', () => {
      // Owner, 2026-09-09: services first — adding or removing one sets the
      // duration; the barber types over it afterwards if they want to.
      const host = render();
      expect(type(host, '95').value).toBe('95');
      expect(find(host, 'staff-visit-catalog')).not.toBeNull();
      click(host, 'staff-visit-add-service');
      click(host, 'staff-visit-service-wash');
      click(host, 'staff-visit-service-apply');
      // 45 of services became 55, and the typed 95 went with the change.
      expect(
        (find(host, 'staff-visit-duration') as HTMLInputElement).value,
      ).toBe('55');
      expect(find(host, 'staff-visit-catalog')).toBeNull();
      expect(text(host, 'staff-visit-frame-summary')).toContain('10:55');
    });
  });

  /*
   * ── CREATING ────────────────────────────────────────────────────────
   *
   * The same sheet, drafting a visit that does not exist yet: an empty
   * appointment id. Nothing to save until there is a service, because a
   * visit without one is not a visit; then the whole draft publishes.
   */
  describe('a new visit', () => {
    const fresh = () =>
      visit({
        appointmentId: null,
        rowId: 'new-1',
        // The dashboard hands a new visit a 30-minute span to draw.
        endMinute: trackMinute(630),
        legs: [],
        clientLabel: '',
        clientUserId: null,
        phone: null,
        phoneHref: null,
        bookingStatus: null,
        statusLabel: 'Нов час',
        primaryVerb: null,
        priceLabel: null,
      });

    it('has no head — the ＋ already chose — invites a client, and withholds Запази', () => {
      const host = render(fresh());
      expect(find(host, 'staff-visit-state')).toBeNull();
      // Nothing to cancel yet.
      expect(find(host, 'staff-visit-exits')).toBeNull();
      expect(find(host, 'staff-visit-add-client')).not.toBeNull();
      expect(find(host, 'staff-visit-save')).toBeNull();
      // A default span, so the frame has a block to draw and drag.
      expect(
        (find(host, 'staff-visit-duration') as HTMLInputElement).value,
      ).toBe('30');
    });

    it('adds a new client from the dock, with what was typed already in place', () => {
      // «Нов клиент» is always in the dock of the search (owner,
      // 2026-09-09), and a typed number lands in the phone field, a name in
      // the name field. The ✓ seats the person and returns to the ladder.
      const host = render(fresh());
      click(host, 'staff-visit-add-client');
      expect(find(host, 'staff-visit-new-client-dock')).not.toBeNull();
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      query.value = '0888 123 456';
      query.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      click(host, 'staff-visit-new-client-dock');
      expect(find(host, 'staff-visit-page')?.dataset['visitPage']).toBe(
        'clientNew',
      );
      expect(
        (find(host, 'staff-visit-new-name') as HTMLInputElement).value,
      ).toBe('');
      // Nothing is owed (owner, 2026-11-06): the ✓ stands ready on a
      // blank name, and the blank says what the person will be called.
      expect(
        (find(host, 'staff-visit-new-client-save') as HTMLButtonElement)
          .disabled,
      ).toBe(false);
      expect(
        (find(host, 'staff-visit-new-name') as HTMLInputElement).placeholder,
      ).toBe('Случаен клиент');
      const name = find(host, 'staff-visit-new-name') as HTMLInputElement;
      name.value = 'Петър Нов';
      name.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      click(host, 'staff-visit-new-client-save');
      // A person just created has no service: the catalogue opens for
      // them at once (the auto-push flow, 2026-09-24).
      expect(find(host, 'staff-visit-page')?.dataset['visitPage']).toBe(
        'service',
      );
      expect(servedFor(host)).toBe('Петър Нов');
      back();
      const row = host.querySelector<HTMLElement>(
        '[data-testid^="staff-visit-client-row-guest-"]',
      );
      expect(row?.textContent).toContain('Петър Нов');
      expect(row?.textContent).toContain('+359');
    });

    it('keeps the number and the mail of a walk-in through the create (OR-26)', () => {
      const host = render(fresh());
      const commits: VisitEditorCommit[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-add-client');
      const query = find(host, 'staff-visit-client-query') as HTMLInputElement;
      query.value = 'Иван Тодоров 0888 123 123 ivan@mail.bg';
      query.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      click(host, 'staff-visit-new-client');
      click(host, 'staff-visit-new-client-save');
      click(host, 'staff-visit-service-fade');
      click(host, 'staff-visit-service-apply');
      click(host, 'staff-visit-save');
      expect(commits).toHaveLength(1);
      // The walk-in is the visit's one person: both reach the booking.
      expect(commits[0]?.clients).toEqual([
        {
          id: expect.stringMatching(/^guest-[0-9a-z]+-\d+$/),
          label: 'Иван Тодоров',
          phone: '+359888123123',
          email: 'ivan@mail.bg',
        },
      ]);
    });

    it('seats a walk-in with no name as «Случаен клиент», numbered past the visit', () => {
      // A walk-in may give nothing, or only a number (owner, 2026-11-06).
      const host = render(fresh());
      const commits: VisitEditorCommit[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-add-client');
      click(host, 'staff-visit-new-client-dock');
      click(host, 'staff-visit-new-client-save');
      click(host, 'staff-visit-service-fade');
      click(host, 'staff-visit-service-apply');
      click(host, 'staff-visit-save');
      expect(commits[0]?.clients).toEqual([
        {
          id: expect.stringMatching(/^guest-[0-9a-z]+-\d+$/),
          label: 'Случаен клиент',
          phone: null,
          email: null,
        },
      ]);
      // The next blank is not the first one's twin.
      click(host, 'staff-visit-add-client');
      click(host, 'staff-visit-new-client-dock');
      expect(
        (find(host, 'staff-visit-new-name') as HTMLInputElement).placeholder,
      ).toBe('Случаен клиент 2');
    });

    it('never hands a new guest an id already on the visit', () => {
      // `guest-${length}` re-minted after a removal, and the flow took the
      // third guest for served (found in review, 2026-09-24).
      const host = render(fresh());
      const addGuest = (name: string) => {
        click(host, 'staff-visit-new-client-dock');
        const field = find(host, 'staff-visit-new-name') as HTMLInputElement;
        field.value = name;
        field.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        click(host, 'staff-visit-new-client-save');
        // The catalogue opens for the newcomer; leave it for the next one.
        expect(find(host, 'staff-visit-page')?.dataset['visitPage']).toBe(
          'service',
        );
        back();
      };
      click(host, 'staff-visit-add-client');
      addGuest('Гост Едно');
      click(host, 'staff-visit-add-client');
      addGuest('Гост Две');
      // Untick the first on the search page, then add a third.
      click(host, 'staff-visit-add-client');
      // The picked group's row un-picks on tap.
      const first = host.querySelector<HTMLElement>(
        '[data-testid^="staff-visit-picked-guest-"]',
      );
      expect(first).not.toBeNull();
      first?.click();
      fixture.detectChanges();
      addGuest('Гост Три');
      const ids = [
        ...host.querySelectorAll<HTMLElement>(
          '[data-testid^="staff-visit-client-row-guest-"]',
        ),
      ].map((row) => row.getAttribute('data-testid'));
      expect(ids).toHaveLength(2);
      expect(new Set(ids).size).toBe(2);
      expect(find(host, 'staff-visit-choose-service')).not.toBeNull();
    });

    it('goes back from the form to the search, not to the ladder', () => {
      const host = render(fresh());
      click(host, 'staff-visit-add-client');
      click(host, 'staff-visit-new-client-dock');
      back();
      expect(find(host, 'staff-visit-page')?.dataset['visitPage']).toBe(
        'clientSearch',
      );
      back();
      expect(find(host, 'staff-visit-page')).toBeNull();
    });

    it('changes barber before any service, and seats the service on that chair', () => {
      // Owner, 2026-09-09: on a new visit the chair row re-chaired nothing,
      // because there was no leg yet. The draft carries the chair itself.
      fixture.componentRef.setInput('uiBarbers', [
        { id: 'ivan', label: 'Иван', tone: 0, avatarSrc: null },
        { id: 'stefan', label: 'Стефан', tone: 2, avatarSrc: null },
      ]);
      const host = render(fresh());
      const chairs: string[] = [];
      fixture.componentInstance.chairChanged.subscribe((id) => chairs.push(id));
      click(host, 'staff-visit-barber-ivan');
      click(host, 'staff-visit-barber-pick-stefan');
      expect(chairs.at(-1)).toBe('stefan');
      expect(text(host, 'staff-visit-frame-summary')).toContain('Стефан');
      expect(find(host, 'staff-visit-barber-stefan')).not.toBeNull();

      const commits: { legs: { barberId: string }[] }[] = [];
      fixture.componentInstance.committed.subscribe((c) =>
        commits.push(c as unknown as (typeof commits)[number]),
      );
      click(host, 'staff-visit-add-service');
      click(host, 'staff-visit-service-fade');
      click(host, 'staff-visit-service-apply');
      click(host, 'staff-visit-save');
      expect(commits[0]?.legs.map((leg) => leg.barberId)).toEqual(['stefan']);
    });

    it('seats a service once for a person — a tick, never a count — and re-takes one seat’s variant', () => {
      // Owner, 2026-11-06: one person cannot take the same service twice;
      // another of the same is another client. The page opens on the seat
      // ticked, with no stepper to add a second.
      const host = render(fresh());
      const rows = () =>
        host.querySelectorAll<HTMLElement>(
          'li[data-testid^="staff-visit-leg-"]',
        );
      const seatOf = (index: number) =>
        rows()[index]?.dataset['testid']?.replace('staff-visit-leg-', '') ?? '';

      click(host, 'staff-visit-add-service');
      click(host, 'staff-visit-service-cut:short');
      click(host, 'staff-visit-service-apply');
      expect(rows().length).toBe(1);
      click(host, 'staff-visit-add-service');
      expect(
        find(host, 'staff-visit-service-cut:short')?.hasAttribute(
          'data-checked',
        ),
      ).toBe(true);
      expect(host.querySelector('ui-count-stepper')).toBeNull();
      back();

      // The variant chip re-takes the variant for the seat.
      click(host, `staff-visit-leg-variant-${seatOf(0)}`);
      pickOpen(host, 'staff-visit-variant-pick-long');
      expect(rows()[0]?.textContent).toContain('Дълга коса');
      const commits: { legs: { serviceId: string; variantId: string }[] }[] =
        [];
      fixture.componentInstance.committed.subscribe((c) =>
        commits.push(c as unknown as (typeof commits)[number]),
      );
      click(host, 'staff-visit-save');
      expect(
        commits[0]?.legs.map((leg) => `${leg.serviceId}@${leg.variantId}`),
      ).toEqual(['cut@long']);

      // «−» takes the row off.
      click(host, `staff-visit-remove-leg-${seatOf(0)}`);
      expect(rows().length).toBe(0);
    });
    it('offers Запази once a service is picked, and publishes it', () => {
      const host = render(fresh());
      const commits: { legs: { serviceId: string }[] }[] = [];
      fixture.componentInstance.committed.subscribe((c) =>
        commits.push(c as unknown as { legs: { serviceId: string }[] }),
      );
      click(host, 'staff-visit-add-service');
      click(host, 'staff-visit-service-fade');
      click(host, 'staff-visit-service-apply');
      expect(find(host, 'staff-visit-save')).not.toBeNull();
      click(host, 'staff-visit-save');
      expect(commits[0]?.legs.map((leg) => leg.serviceId)).toEqual(['fade']);
    });

    it('mints the draft seat and guest ids in their stored draft-/guest- formats', () => {
      // The edit pipeline STORES these ids (UR-11): the clock's reading in
      // base 36 is the stamp, and the sheet's counter joins it, so two
      // mints under one reading are still two.
      const stamp = EDITOR_NOW_MS.toString(36);
      const host = render(fresh());
      const commits: VisitEditorCommit[] = [];
      fixture.componentInstance.committed.subscribe((c) => commits.push(c));
      click(host, 'staff-visit-add-client');
      click(host, 'staff-visit-new-client-dock');
      const name = find(host, 'staff-visit-new-name') as HTMLInputElement;
      name.value = 'Петър Нов';
      name.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      click(host, 'staff-visit-new-client-save');
      // The catalogue opens for the newcomer; two picks, two seats.
      click(host, 'staff-visit-service-fade');
      click(host, 'staff-visit-service-wash');
      click(host, 'staff-visit-service-apply');
      click(host, 'staff-visit-save');
      expect(commits).toHaveLength(1);
      const [guest] = commits[0]?.clients ?? [];
      const guestShape = /^guest-([0-9a-z]+)-(\d+)$/;
      expect(guest?.id).toMatch(guestShape);
      expect(guest?.id.match(guestShape)?.[1]).toBe(stamp);
      const seats = commits[0]?.legs.map((leg) => leg.seatId) ?? [];
      const seatShape = /^draft-(fade|wash)-([0-9a-z]+)-(\d+)$/;
      expect(seats.map((seat) => seat.match(seatShape)?.slice(1, 3))).toEqual([
        ['fade', stamp],
        ['wash', stamp],
      ]);
      expect(new Set(seats).size).toBe(2);
      expect(commits[0]?.legs.map((leg) => leg.clientId)).toEqual([
        guest?.id,
        guest?.id,
      ]);
    });

    /*
     * ── THE PARTY GRAMMAR ──────────────────────────────────────────────
     *
     * A visit for two is two people with a service each, never one person
     * with a crowd beside them. Every leg names its person; a person
     * without a service withholds Запази and says why; the leg page grows a
     * `За кого` row only once there is a choice to make.
     */
    describe('a party', () => {
      const CLIENTS = [
        {
          id: 'user-martin',
          label: 'Мартин Илиев',
          phone: '+359 88 1',
          meta: null,
        },
        { id: 'user-petar', label: 'Петър Ганев', phone: null, meta: null },
      ];
      const legRow = (host: HTMLElement) =>
        host.querySelector<HTMLElement>(
          '[data-testid^="staff-visit-leg-draft-"]',
        );
      const withTwo = () => {
        const host = render(fresh());
        fixture.componentRef.setInput('uiClients', CLIENTS);
        fixture.detectChanges();
        click(host, 'staff-visit-add-client');
        click(host, 'staff-visit-client-user-martin');
        click(host, 'staff-visit-client-user-petar');
        back();
        return host;
      };

      // THE PEOPLE OVER THE FIELD (owner, 2026-11-06): the visit's people
      // ride the dock's search as chips — the one the picks seat for
      // selected, a tap moving them to another — and a glyph chip brings
      // another person onto the visit.
      it('seats the picks for the person chosen on the dock, and adds a person from there', () => {
        const host = withTwo();
        click(host, 'staff-visit-add-service');
        // A glyph chip brings another person onto the visit.
        click(host, 'staff-visit-service-add-client');
        expect(
          find(host, 'staff-visit-page')?.getAttribute('data-visit-page'),
        ).toBe('clientSearch');
        back();
        expect(
          host.querySelectorAll('[data-testid="staff-visit-service-person"]')
            .length,
        ).toBe(2);
        // The first is served unless another is chosen; Петър is chosen.
        expect(servedFor(host)).toBe('Мартин Илиев');
        host
          .querySelector<HTMLElement>(
            '[data-testid="staff-visit-service-person"][data-person="user-petar"]',
          )
          ?.click();
        fixture.detectChanges();
        expect(servedFor(host)).toBe('Петър Ганев');
        click(host, 'staff-visit-service-beard');
        click(host, 'staff-visit-service-apply');
        // Мартин is still waiting: his catalogue, without a tap.
        expect(servedFor(host)).toBe('Мартин Илиев');
        click(host, 'staff-visit-service-fade');
        click(host, 'staff-visit-service-apply');

        const commits: { legs: { serviceId: string; clientId: string }[] }[] =
          [];
        fixture.componentInstance.committed.subscribe((c) =>
          commits.push(c as unknown as (typeof commits)[number]),
        );
        click(host, 'staff-visit-save');
        expect(
          commits[0]?.legs.map((leg) => [leg.serviceId, leg.clientId]),
        ).toEqual([
          ['beard', 'user-petar'],
          ['fade', 'user-martin'],
        ]);
      });

      // THE AUTO-PUSH FLOW (owner, 2026-09-24): the add-client page's ✓
      // asks the party's next question at once — the catalogue, for the
      // person without a service — and hands on to the next one waiting.
      it('confirms the add-client page into the catalogue for each person without a service, seating the picks for them', () => {
        const host = render(fresh());
        fixture.componentRef.setInput('uiClients', CLIENTS);
        fixture.detectChanges();
        click(host, 'staff-visit-add-client');
        click(host, 'staff-visit-client-user-martin');
        click(host, 'staff-visit-client-user-petar');
        click(host, 'staff-visit-page-done');

        expect(
          find(host, 'staff-visit-page')?.getAttribute('data-visit-page'),
        ).toBe('service');
        expect(servedFor(host)).toBe('Мартин Илиев');
        click(host, 'staff-visit-service-fade');
        click(host, 'staff-visit-service-apply');
        // Петър is still waiting: his catalogue, without a tap.
        expect(servedFor(host)).toBe('Петър Ганев');
        click(host, 'staff-visit-service-beard');
        click(host, 'staff-visit-service-apply');
        expect(find(host, 'staff-visit-page')).toBeNull();
        expect(find(host, 'staff-visit-choose-service')).toBeNull();

        const commits: { legs: { serviceId: string; clientId: string }[] }[] =
          [];
        fixture.componentInstance.committed.subscribe((c) =>
          commits.push(c as unknown as (typeof commits)[number]),
        );
        click(host, 'staff-visit-save');
        expect(
          commits[0]?.legs.map((leg) => [leg.serviceId, leg.clientId]),
        ).toEqual([
          ['fade', 'user-martin'],
          ['beard', 'user-petar'],
        ]);
      });

      it('asks the first person on a new visit for their service too, and hands a cut picked before anyone was named to them', () => {
        // The ≤1-person guard silenced a new visit's first person (found in
        // review, 2026-09-24): «Нов час» → add Мартин → ✓ opened nothing.
        const host = render(fresh());
        fixture.componentRef.setInput('uiClients', CLIENTS);
        fixture.detectChanges();
        click(host, 'staff-visit-add-client');
        click(host, 'staff-visit-client-user-martin');
        click(host, 'staff-visit-page-done');
        expect(servedFor(host)).toBe('Мартин Илиев');
        back();
        expect(find(host, 'staff-visit-choose-service')).not.toBeNull();

        // A cut picked BEFORE the first person joined belongs to them:
        // the second person is the one asked.
        const again = render(fresh());
        click(again, 'staff-visit-add-service');
        click(again, 'staff-visit-service-fade');
        click(again, 'staff-visit-service-apply');
        click(again, 'staff-visit-add-client');
        click(again, 'staff-visit-client-user-martin');
        click(again, 'staff-visit-page-done');
        expect(find(again, 'staff-visit-page')).toBeNull();
        click(again, 'staff-visit-add-client');
        click(again, 'staff-visit-client-user-petar');
        click(again, 'staff-visit-page-done');
        expect(servedFor(again)).toBe('Петър Ганев');
        click(again, 'staff-visit-service-beard');
        click(again, 'staff-visit-service-apply');
        const commits: { legs: { serviceId: string; clientId: string }[] }[] =
          [];
        fixture.componentInstance.committed.subscribe((c) =>
          commits.push(c as unknown as (typeof commits)[number]),
        );
        click(again, 'staff-visit-save');
        expect(
          commits[0]?.legs.map((leg) => [leg.serviceId, leg.clientId]),
        ).toEqual([
          ['fade', 'user-martin'],
          ['beard', 'user-petar'],
        ]);
      });

      it('withholds Запази until everyone has a service, and says so', () => {
        const host = withTwo();
        click(host, 'staff-visit-add-service');
        click(host, 'staff-visit-service-fade');
        click(host, 'staff-visit-service-apply');
        // One service, two people: the second is not served yet.
        expect(find(host, 'staff-visit-save')).toBeNull();
        expect(find(host, 'staff-visit-choose-service')).not.toBeNull();
        // The leg names its person, now that there is more than one — on
        // screen, not only in its person chip's hidden name.
        expect(visibleText(legRow(host))).toContain('Мартин Илиев');

        click(host, 'staff-visit-add-service');
        click(host, 'staff-visit-service-beard');
        click(host, 'staff-visit-service-apply');
        // Both seeded to the first person — still one unserved.
        expect(find(host, 'staff-visit-save')).toBeNull();

        const commits: { legs: { serviceId: string; clientId: string }[] }[] =
          [];
        fixture.componentInstance.committed.subscribe((c) =>
          commits.push(c as unknown as (typeof commits)[number]),
        );
        // The row's person chip hands the beard to Петър.
        const beard = host.querySelectorAll<HTMLElement>(
          '[data-testid^="staff-visit-leg-draft-"]',
        )[1];
        const chip = beard?.querySelector<HTMLElement>(
          '[data-testid^="staff-visit-leg-person-"]',
        );
        expect(nameOf(chip)).toContain('Мартин Илиев');
        expect(chip?.querySelector('ui-avatar')).toBeNull();
        expect(chip?.querySelector('ui-icon')?.getAttribute('data-name')).toBe(
          'contact.person',
        );
        chip?.click();
        fixture.detectChanges();
        pickOpen(host, 'staff-visit-leg-client-user-petar');

        expect(find(host, 'staff-visit-choose-service')).toBeNull();
        click(host, 'staff-visit-save');
        expect(
          commits[0]?.legs.map((leg) => [leg.serviceId, leg.clientId]),
        ).toEqual([
          ['fade', 'user-martin'],
          ['beard', 'user-petar'],
        ]);
      });

      it('asks WHAT before WHEN, on a new visit and an old one', () => {
        // Owner, 2026-09-09: a barber should not have to remember how long a
        // service takes before placing it — the duration follows from the
        // services and the start came from the tap on the grid. The same
        // order on both, so the sheet reads one way.
        for (const vm of [fresh(), visit()]) {
          const host = render(vm);
          const root = find(host, 'staff-visit-root');
          const services = root?.querySelector('.staff-visit__group--services');
          const frame = find(host, 'staff-visit-frame');
          expect(services).not.toBeNull();
          expect(
            services!.compareDocumentPosition(frame!) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          ).toBeTruthy();
        }
      });

      it('reopens a saved party as a party: each person a row, each leg named', () => {
        const host = render(
          visit({
            people: [
              {
                id: draftPersonKey('user-martin'),
                label: 'Мартин Илиев',
                phone: '+359 88 1',
                phoneHref: 'tel:+359881',
                meta: null,
                email: null,
              },
              {
                id: draftPersonKey('guest-Петър Гост'),
                label: 'Петър Гост',
                phone: null,
                phoneHref: null,
                meta: null,
                email: null,
              },
            ],
            legs: [
              {
                seatId: SeatId.of('seat-cut'),
                serviceId: ServiceId.of('cut'),
                variantId: null,
                clientId: draftPersonKey('user-martin'),
                serviceLabel: 'Подстригване',
                durationMinutes: mins(30),
                priceLabel: '20,00 €',
                priceCents: cents(2000),
                currency: Currency.EUR,
                barberId: BarberId.of('ivan'),
                barberName: 'Иван',
                barberTone: 1,
                overridden: false,
              },
              {
                seatId: SeatId.of('seat-beard'),
                serviceId: ServiceId.of('beard'),
                variantId: null,
                clientId: draftPersonKey('guest-Петър Гост'),
                serviceLabel: 'Оформяне на брада',
                durationMinutes: mins(15),
                priceLabel: '8,00 €',
                priceCents: cents(800),
                currency: Currency.EUR,
                barberId: BarberId.of('ivan'),
                barberName: 'Иван',
                barberTone: 1,
                overridden: false,
              },
            ],
          }),
        );
        expect(
          host.querySelectorAll('[data-testid^="staff-visit-client-row-"]')
            .length,
        ).toBe(2);
        expect(text(host, 'staff-visit-leg-line-seat-cut')).toContain(
          'Мартин Илиев',
        );
        expect(text(host, 'staff-visit-leg-line-seat-beard')).toContain(
          'Петър Гост',
        );
        expect(
          host.querySelectorAll('.staff-visit__group--clients ui-avatar'),
        ).toHaveLength(2);
        expect(
          host.querySelector('.staff-visit__group--services ui-avatar'),
        ).toBeNull();
        // Everyone is served, so the party is saveable the moment it changes.
        expect(find(host, 'staff-visit-choose-service')).toBeNull();
      });

      it('draws no За кого for one person, and a person leaving a party takes their services', () => {
        const host = withTwo();
        click(host, 'staff-visit-add-service');
        click(host, 'staff-visit-service-fade');
        click(host, 'staff-visit-service-apply');
        legRow(host)
          ?.querySelector<HTMLElement>(
            '[data-testid^="staff-visit-leg-person-"]',
          )
          ?.click();
        fixture.detectChanges();
        pickOpen(host, 'staff-visit-leg-client-user-petar');
        expect(legRow(host)?.textContent).toContain('Петър Ганев');

        // Петър leaves — a tap on his row in «На посещението» — and his
        // fade leaves WITH him (2026-09-24: one rule for a person leaving;
        // handing his cut to Мартин rewrote a booking without asking).
        click(host, 'staff-visit-add-client');
        click(host, 'staff-visit-picked-user-petar');
        back();
        expect(legRow(host)).toBeNull();
        // Мартин is left with nothing: the dock asks for his service.
        expect(find(host, 'staff-visit-save')).toBeNull();
        expect(find(host, 'staff-visit-choose-service')).not.toBeNull();
      });

      // The owner, 2026-09-24: "having multiple clients should be possible
      // to remove one of them" — the service rows' own «−» and swipe.
      it("takes a party's person off with the row's «−» — with their services — and never the last one", () => {
        const host = render(
          visit({
            people: [
              {
                id: draftPersonKey('user-martin'),
                label: 'Мартин Илиев',
                phone: '+359 88 1',
                phoneHref: 'tel:+359881',
                meta: null,
                email: null,
              },
              {
                id: draftPersonKey('guest-son'),
                label: 'Синът',
                phone: null,
                phoneHref: null,
                meta: null,
                email: null,
              },
            ],
            legs: [
              {
                seatId: SeatId.of('seat-cut'),
                serviceId: ServiceId.of('cut'),
                variantId: null,
                serviceLabel: 'Класическо подстригване',
                durationMinutes: mins(30),
                priceLabel: '20,00 €',
                priceCents: cents(2000),
                currency: Currency.EUR,
                barberId: BarberId.of('ivan'),
                barberName: 'Иван',
                barberTone: 0,
                overridden: false,
                clientId: draftPersonKey('user-martin'),
              },
              {
                seatId: SeatId.of('seat-kid'),
                serviceId: ServiceId.of('cut'),
                variantId: null,
                serviceLabel: 'Класическо подстригване',
                durationMinutes: mins(30),
                priceLabel: '20,00 €',
                priceCents: cents(2000),
                currency: Currency.EUR,
                barberId: BarberId.of('ivan'),
                barberName: 'Иван',
                barberTone: 0,
                overridden: false,
                clientId: draftPersonKey('guest-son'),
              },
            ],
          }),
        );
        const remove = find(host, 'staff-visit-remove-client-guest-son');
        expect(nameOf(remove)).toBe('Махни: Синът');
        // The swipe's act, the row's destructive swipe action: its name
        // starts with the word it shows.
        const act = find(host, 'staff-visit-swipe-client-guest-son');
        expect(act?.getAttribute('data-role')).toBe('destructive');
        expect(visibleText(act).trim()).toBe('Премахни');
        expect(act?.getAttribute('aria-label')).toBe('Премахни: Синът');
        expect(
          find(host, 'staff-visit-client-guest-son-swipe')?.contains(
            act ?? null,
          ),
        ).toBe(true);
        // The row itself still opens the person's page.
        expect(find(host, 'staff-visit-client-row-guest-son')?.tagName).toBe(
          'BUTTON',
        );
        // The keyboard path, through the act: focus goes on to the add row,
        // which takes the last person's place.
        document.body.appendChild(host);
        act?.focus();
        fixture.detectChanges();
        act?.click();
        fixture.detectChanges();
        expect(document.activeElement).toBe(
          find(host, 'staff-visit-add-client'),
        );
        host.remove();
        expect(find(host, 'staff-visit-client-row-guest-son')).toBeNull();
        expect(find(host, 'staff-visit-leg-seat-kid')).toBeNull();
        expect(find(host, 'staff-visit-leg-seat-cut')).not.toBeNull();
        // The last person is the visit's: no «−» on Мартин.
        expect(find(host, 'staff-visit-remove-client-user-martin')).toBeNull();

        const commits: { legs: { seatId: string }[] }[] = [];
        fixture.componentInstance.committed.subscribe((c) =>
          commits.push(c as unknown as (typeof commits)[number]),
        );
        click(host, 'staff-visit-save');
        expect(commits[0]?.legs.map((leg) => leg.seatId)).toEqual(['seat-cut']);
      });

      it('never saves a visit with no services left: the dock asks for one instead', () => {
        const host = render();
        // Every service off, one «−» at a time.
        for (;;) {
          const next = host.querySelector<HTMLElement>(
            '[data-testid^="staff-visit-remove-leg-"]',
          );
          if (next === null) break;
          next.click();
          fixture.detectChanges();
        }
        expect(find(host, 'staff-visit-save')).toBeNull();
        expect(find(host, 'staff-visit-choose-service')).not.toBeNull();
        click(host, 'staff-visit-choose-service');
        expect(
          find(host, 'staff-visit-page')?.getAttribute('data-visit-page'),
        ).toBe('service');
      });

      it("names whose share a party chair's cancel calls off", () => {
        const host = render(
          visit({
            overflowVerbs: [
              {
                rowVerb: BookingStatus.Cancelled,
                label: 'Откажи',
                destructive: true,
              },
            ],
            peers: [
              {
                rowId: 'appt#niko',
                clientLabel: 'Стоян Колев',
                chairName: 'Нико',
                chairTone: 1,
                timeLabel: '16:00 – 16:45',
              },
            ],
          }),
        );
        expect(text(host, 'staff-visit-cancel')).toContain(
          'Откажи за Мартин Илиев',
        );
      });
    });
  });

  /*
   * ── THE END, AS A CLOCK ─────────────────────────────────────────────
   * The duration row's title is a choice (owner, 2026-09-09): the same
   * fact, entered as minutes or as an end time. Both write the override.
   */
  describe('the duration row', () => {
    it('offers Край as the other way of saying the same thing', () => {
      const host = render();
      expect(text(host, 'staff-visit-timing-mode')).toContain('Времетраене');
      expect(find(host, 'staff-visit-end')).toBeNull();
      click(host, 'staff-visit-timing-mode');
      click(host, 'staff-visit-timing-end');
      expect(text(host, 'staff-visit-timing-mode')).toContain('Край');
      expect(find(host, 'staff-visit-duration')).toBeNull();
      // 10:00 + 45 min, the fixture's derived end.
      expect((find(host, 'staff-visit-end') as HTMLInputElement).value).toBe(
        '10:45',
      );
    });

    it('turns a typed end into a duration, and a past-midnight end into the next day', () => {
      const host = render();
      click(host, 'staff-visit-timing-mode');
      click(host, 'staff-visit-timing-end');
      const end = find(host, 'staff-visit-end') as HTMLInputElement;
      end.value = '11:30';
      end.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(text(host, 'staff-visit-frame-summary')).toContain('11:30');
      click(host, 'staff-visit-timing-mode');
      click(host, 'staff-visit-timing-duration');
      expect(
        (find(host, 'staff-visit-duration') as HTMLInputElement).value,
      ).toBe('90');

      // Start 10:00, end typed 00:15 → tomorrow: 14 h 15 min = 855.
      click(host, 'staff-visit-timing-mode');
      click(host, 'staff-visit-timing-end');
      const again = find(host, 'staff-visit-end') as HTMLInputElement;
      again.value = '00:15';
      again.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      click(host, 'staff-visit-timing-mode');
      click(host, 'staff-visit-timing-duration');
      expect(
        (find(host, 'staff-visit-duration') as HTMLInputElement).value,
      ).toBe('855');
    });
  });

  /*
   * ── AFTER THE CUT, AND DURING IT ───────────────────────────────────────
   * Owner, 2026-09-09: a 10:00 cut at 09:55 read «Минал» (seed data), and a
   * finished visit could not be corrected. A finished visit is EDITABLE —
   * the sheet gets filled in after the cut; a cancelled one is not. And a
   * visit inside its own window, unstamped, is «В момента».
   */
  describe('a finished visit', () => {
    it('is still editable — rows, frame and services', () => {
      const host = render(
        visit({ bookingStatus: BookingStatus.Completed, statusLabel: 'Минал' }),
      );
      expect(find(host, 'staff-visit-remove-leg-seat-cut')).not.toBeNull();
      expect(find(host, 'staff-visit-add-service')).not.toBeNull();
      expect(find(host, 'staff-visit-duration')).not.toBeNull();
      // …the head says nothing, and the next visit is on offer at the foot.
      expect(find(host, 'staff-visit-state')).toBeNull();
      expect(
        find(host, 'staff-visit-rebook')?.closest(
          '[data-testid="staff-visit-exits"]',
        ),
      ).not.toBeNull();
    });

    it('locks a cancelled one — nothing happened, nothing to correct', () => {
      const host = render(
        visit({
          bookingStatus: BookingStatus.Cancelled,
          statusLabel: 'Отказан',
        }),
      );
      expect(find(host, 'staff-visit-remove-leg-seat-cut')).toBeNull();
      expect(find(host, 'staff-visit-add-service')).toBeNull();
      expect(find(host, 'staff-visit-duration')).toBeNull();
    });
  });

  /*
   * ── THE SERVICE PAGE'S VARIANT ROW AND CATALOGUE READOUT (2026-09-09) ──
   */
  describe('money and length, after the service page', () => {
    it('keeps the bill to the discount and the tip — no seat lines, whoever the user is', () => {
      // Owner, 2026-09-16: "the price and service row should be removed
      // from there" — the ladder already names every seat and the dock
      // already sums them; a second list of the same names with a figure
      // each was one number twice. Repricing moves to the service page
      // when it exists, so the sheet takes no `uiMayReprice` any more.
      const host = render();
      expect(text(host, 'staff-visit-leg-line-seat-cut')).toBe('30 мин');
      const money = find(host, 'staff-visit-money');
      expect(money).not.toBeNull();
      expect(
        money?.querySelector('[data-testid^="staff-visit-price-row-"]'),
      ).toBeNull();
      expect(
        money?.querySelector('[data-testid^="staff-visit-leg-price-"]'),
      ).toBeNull();
      expect(money?.querySelector('ui-unit-field')).toBeNull();
      expect(
        [...(money?.querySelectorAll('li') ?? [])].map((row) =>
          row.querySelector('[data-testid]')?.getAttribute('data-testid'),
        ),
      ).toEqual(['staff-visit-discount-row', 'staff-visit-tip']);
      // A seat added in this draft is a row on the ladder and nothing on
      // the bill.
      click(host, 'staff-visit-add-service');
      click(host, 'staff-visit-service-wash');
      click(host, 'staff-visit-service-apply');
      expect(
        host.querySelector('[data-testid^="staff-visit-leg-draft-"]'),
      ).not.toBeNull();
      expect(
        money?.querySelector('[data-testid^="staff-visit-price-row-"]'),
      ).toBeNull();
    });

    it('reads out the catalogue total and the distance when the visit is shortened', () => {
      const host = render();
      expect(find(host, 'staff-visit-catalog')).toBeNull();
      const field = find(host, 'staff-visit-duration') as HTMLInputElement;
      field.value = '35';
      field.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(text(host, 'staff-visit-catalog')).toBe(
        'Каталог: 45 мин · −10 мин',
      );
      expect(text(host, 'staff-grid-tag')).toBe('−10 мин');
    });
  });

  it('replaces the add-note row with the textarea, in place', () => {
    const host = render();

    // At rest the group is one row, and the row says what it is — which is
    // why there is no heading over it.
    expect(text(host, 'staff-visit-add-note')).toBe('Добави бележка');
    expect(find(host, 'staff-visit-note-field')).toBeNull();

    click(host, 'staff-visit-add-note');

    const field = find(host, 'staff-visit-note-field');
    expect(field?.tagName).toBe('TEXTAREA');
    // The button BECAME the field: it is not still sitting above it.
    expect(find(host, 'staff-visit-add-note')).toBeNull();

    // And the client's own words are a quotation outside every group —
    // never merged with the team's note, never a control — and ATTRIBUTED,
    // so nobody mistakes them for the shop's (owner review 2026-09-08).
    const quote = find(host, 'staff-visit-client-note');
    expect(quote?.querySelector('blockquote')?.textContent?.trim()).toBe(
      'Закъснявам 5 минути.',
    );
    expect(quote?.querySelector('figcaption')?.textContent?.trim()).toBe(
      'От клиента',
    );
    expect(quote?.closest('.ui-list-group')).toBeNull();
  });

  describe('full screen', () => {
    it('lifts the frame to full screen and back, and Escape leaves it without reaching the sheet', () => {
      // Owner, 2026-09-10; HIG: an expand control top-trailing, the same
      // control flipped to leave, and always an obvious way out.
      const host = render();
      const frame = find(host, 'staff-visit-frame');
      const toggle = find(host, 'staff-visit-frame-expand');
      expect(frame?.hasAttribute('data-expanded')).toBe(false);
      expect(nameOf(toggle)).toBe('На цял екран');

      // Either way through, the block is centred again in the picture's
      // new height (owner, 2026-09-10: "on exit the event should be
      // scrolled to, centred") — instantly, under the view transition.
      const grid = fixture.debugElement.query(By.directive(StaffTimeGrid))
        .componentInstance as StaffTimeGrid;
      const recentred = vi.spyOn(grid, 'recenter');

      click(host, 'staff-visit-frame-expand');
      expect(frame?.hasAttribute('data-expanded')).toBe(true);
      // The whole screen: a manual popover while expanded, so the top
      // layer positions it against the viewport, not the sheet's surface.
      expect(frame?.getAttribute('popover')).toBe('manual');
      expect(nameOf(toggle)).toBe('Изход от цял екран');
      expect(toggle?.getAttribute('aria-pressed')).toBe('true');
      expect(recentred).toHaveBeenCalledWith('auto');
      recentred.mockClear();

      // Escape inside the frame closes FULL SCREEN, and nothing above it
      // hears the key — the sheet must not take it as "close".
      let reached = 0;
      host.addEventListener('keydown', () => (reached += 1));
      toggle?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      fixture.detectChanges();
      expect(frame?.hasAttribute('data-expanded')).toBe(false);
      expect(frame?.hasAttribute('popover')).toBe(false);
      expect(reached).toBe(0);
      expect(recentred).toHaveBeenCalledWith('auto');

      // Not expanded: Escape is the sheet's, as before.
      toggle?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      expect(reached).toBe(1);
    });
  });

  /*
   * ── THE HEAD OF A SETTLED CHAIR (owner, 2026-09-11) ──────────────────
   * "The cancellation reason or no-show is not showing in the event detail
   * sheets." A settled chair opens on the fact that settled it — whose act,
   * when, and why — where a request's head would sit; a live one has no
   * such head, and a reason nobody gave is silence rather than "no reason".
   */
  describe('the head of a settled chair', () => {
    const head = (host: HTMLElement) =>
      host.querySelector('[data-testid="staff-visit-resolution"]');
    const part = (host: HTMLElement, id: string) =>
      host
        .querySelector(`[data-testid="staff-visit-resolution-${id}"]`)
        ?.textContent?.replace(/\s+/g, ' ')
        .trim() ?? null;

    it("says who called it off, when, and why — in the sheet's one red", () => {
      const host = render(
        visit({
          bookingStatus: BookingStatus.Cancelled,
          statusLabel: 'Отказан',
          resolution: {
            bookingStatus: BookingStatus.Cancelled,
            by: CancelledSide.Client,
            whenLabel: '24.08, 18:40',
            detail: 'Не вдига телефона',
          },
        }),
      );
      expect(head(host)?.getAttribute('data-tone')).toBe('destructive');
      expect(part(host, 'line')).toBe(
        'staff.visit.resolution.cancelledByClient · 24.08, 18:40',
      );
      expect(part(host, 'detail')).toBe('Не вдига телефона');
      // Two rows: the stylesheet keys the glyph's span on it.
      expect(head(host)?.hasAttribute('data-detail')).toBe(true);
    });

    it("reads a no-show as nobody's act, in warning ink, with no reason line", () => {
      const host = render(
        visit({
          bookingStatus: BookingStatus.NoShow,
          statusLabel: 'Пропуснат',
          resolution: {
            bookingStatus: BookingStatus.NoShow,
            by: null,
            whenLabel: '10:15',
            detail: null,
          },
        }),
      );
      expect(head(host)?.getAttribute('data-tone')).toBe('warning');
      expect(part(host, 'line')).toBe('staff.visit.resolution.noShow · 10:15');
      expect(part(host, 'detail')).toBeNull();
      // One row, so the glyph centres on the one line rather than on a
      // line and an empty track's gap.
      expect(head(host)?.hasAttribute('data-detail')).toBe(false);
    });

    it('has nothing to say on a live visit', () => {
      expect(head(render())).toBeNull();
    });
  });

  /*
   * ── THE FRAME'S NEIGHBOURS (owner, 2026-09-11) ────────────────────────
   * Context recedes and the subject does not: a neighbour is a block that is
   * only drawn, and the paint keys on `inert`. Its `past` mark is a fact the
   * drag guards read, and it used to be stamped on every neighbour whatever
   * the clock said.
   */
  describe("the frame's neighbours", () => {
    const neighbour = (host: HTMLElement) =>
      host.querySelector('[data-event-id="neighbour-0"]');

    it('are drawn inert beside the one editable block', () => {
      const host = render();
      expect(neighbour(host)?.hasAttribute('inert')).toBe(true);
      expect(neighbour(host)?.hasAttribute('data-editable')).toBe(false);
      expect(
        host.querySelector('[data-editable]')?.getAttribute('data-event-id'),
      ).toBe('appointment-1');
    });

    it('leave a new visit\'s frame block its data-status="new" and data-editable', () => {
      // A visit not booked yet has no status (`bookingStatus: null`), and
      // its block still prints the word the editable block's ink keys on
      // (`.staff-grid__event[data-editable][data-status]`).
      const fresh = render(
        visit({
          appointmentId: null,
          rowId: 'new-1',
          bookingStatus: null,
          primaryVerb: null,
        }),
      );
      const block = fresh.querySelector('[data-editable]');
      expect(block?.getAttribute('data-event-id')).toBe('');
      expect(block?.getAttribute('data-status')).toBe('new');
      expect(neighbour(fresh)?.hasAttribute('data-status')).toBe(false);
      // A booked visit's block prints its own word instead.
      const booked = render();
      expect(
        booked.querySelector('[data-editable]')?.getAttribute('data-status'),
      ).toBe('confirmed');
      expect(neighbour(booked)?.hasAttribute('data-status')).toBe(false);
    });

    it('are marked past only once their hour has gone', () => {
      // Мартин 09:00 – 09:50; the clock decides.
      expect(
        neighbour(
          render(visit({ now: nowOn('2026-08-26', 560) })),
        )?.hasAttribute('data-past'),
      ).toBe(false);
      expect(
        neighbour(
          render(visit({ now: nowOn('2026-08-26', 600) })),
        )?.hasAttribute('data-past'),
      ).toBe(true);
      // On another day there is no clock, and nothing has gone.
      expect(
        neighbour(render(visit({ now: null })))?.hasAttribute('data-past'),
      ).toBe(false);
    });

    it('name a clash or a span outside the shift under the frame — half-open, and silent on an unreadable roster', () => {
      // Мартин 09:00 – 09:50, the shift 09:00 – 18:00, a 45-minute visit.
      // Each case is its own row, so the draft seeds from it.
      const verdict = (partial: Partial<VisitEditorVm>) =>
        find(render(visit(partial)), 'staff-visit-frame-note')?.getAttribute(
          'data-verdict',
        ) ?? null;
      // 10:00 – 10:45: clear of Мартин, inside the shift — nothing to say.
      expect(verdict({})).toBeNull();
      // 09:30 – 10:15 runs into Мартин's hour.
      expect(
        verdict({
          rowId: 'clash#ivan',
          startMinute: trackMinute(570),
          endMinute: trackMinute(615),
        }),
      ).toBe('conflict');
      // 09:50 – 10:35 starts the minute he ends: no clash.
      expect(
        verdict({
          rowId: 'touch#ivan',
          startMinute: trackMinute(590),
          endMinute: trackMinute(635),
        }),
      ).toBeNull();
      // 17:30 – 18:15 leaves the shift at its close…
      expect(
        verdict({
          rowId: 'late#ivan',
          startMinute: trackMinute(1050),
          endMinute: trackMinute(1095),
        }),
      ).toBe('outsideRoster');
      // …and 08:00 – 08:45 before it opens.
      expect(
        verdict({
          rowId: 'early#ivan',
          startMinute: trackMinute(480),
          endMinute: trackMinute(525),
        }),
      ).toBe('outsideRoster');
      // A roster read to midnight cannot be left: no verdict.
      expect(
        verdict({
          rowId: 'midnight#ivan',
          startMinute: trackMinute(1050),
          endMinute: trackMinute(1095),
          rosterStartMinute: trackMinute(840),
          rosterEndMinute: trackMinute(0),
        }),
      ).toBeNull();
    });

    it('judges the day the frame DRAWS — the redrawn day and chair, not the seeded one (OR-3, DEP-F3)', () => {
      // The seeded day has Мартин at 14:00 – 14:50 in a 09:00 – 18:00
      // shift; the day the frame draws after a re-date (`uiFrameDay`) has
      // Пейо at 10:00 – 10:50 in a 12:00 – 20:00 one.
      const drawn: VisitEditorFrameDay = {
        neighbours: [
          {
            name: 'Пейо',
            startMinute: trackMinute(600),
            endMinute: trackMinute(650),
            tone: 3,
          },
        ],
        rosterStartMinute: trackMinute(720),
        rosterEndMinute: trackMinute(1200),
        nowMinute: null,
      };
      const note = (partial: Partial<VisitEditorVm>) => {
        const host = render(
          visit({
            neighbours: [
              {
                name: 'Мартин',
                startMinute: trackMinute(840),
                endMinute: trackMinute(890),
                tone: 2,
              },
            ],
            ...partial,
          }),
        );
        fixture.componentRef.setInput('uiFrameDay', drawn);
        fixture.detectChanges();
        const line = find(host, 'staff-visit-frame-note');
        return line === null
          ? null
          : {
              verdict: line.getAttribute('data-verdict'),
              words: line.textContent?.trim(),
            };
      };
      // 10:00 – 10:45 runs into the drawn day's Пейо: the line names him
      // (the clash before the shift it also opens before).
      expect(note({ rowId: 'ten#ivan' })).toEqual({
        verdict: 'conflict',
        words: 'Застъпва се с Пейо · 10:00 – 10:50',
      });
      // 14:00 – 14:45 would run into the seeded Мартин, whom the frame no
      // longer draws: silent.
      expect(
        note({
          rowId: 'two#ivan',
          startMinute: trackMinute(840),
          endMinute: trackMinute(885),
        }),
      ).toBeNull();
      // The shift is the drawn day's roster too: 11:00 – 11:45 is before
      // its 12:00 opening…
      expect(
        note({
          rowId: 'eleven#ivan',
          startMinute: trackMinute(660),
          endMinute: trackMinute(705),
        }),
      ).toEqual({
        verdict: 'outsideRoster',
        words: 'Извън смяната — отваря 12:00',
      });
      // …and 18:30 – 19:15, past the seeded day's 18:00 close, is inside it.
      expect(
        note({
          rowId: 'evening#ivan',
          startMinute: trackMinute(1110),
          endMinute: trackMinute(1155),
        }),
      ).toBeNull();
    });

    it('names the clash before the shift (`GridLayoutSystem.frameVerdict`)', () => {
      const verdict = (partial: Partial<VisitEditorVm>) =>
        find(render(visit(partial)), 'staff-visit-frame-note')?.getAttribute(
          'data-verdict',
        ) ?? null;
      // 08:30 – 09:15 opens before the shift AND runs into Мартин: the clash.
      expect(
        verdict({
          rowId: 'both#ivan',
          startMinute: trackMinute(510),
          endMinute: trackMinute(555),
        }),
      ).toBe('conflict');
    });
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * THE CLIENT CARD, WIRED (client-card-redesign §2, §3, §7.5) — the sheet
 * with `client.profile` on: a person's page is `lib-client-card`, and its
 * outputs push the card's pages, four deep at most, each landing back
 * where it came from. The card reads Георги and Мартин through the
 * in-memory readers of both `/testing` entries (their A0 loyalty
 * fixtures), in the app's own words; everything the sheet hands it comes
 * from the VM and the draft, as in production.
 * ──────────────────────────────────────────────────────────────────────── */

/** The app's own catalogue: the card's words are read from it, as in the app. */
@Injectable()
class CatalogueLoader implements TranslocoLoader {
  getTranslation(lang: string): Observable<Translation> {
    const file = resolve(
      __dirname,
      `../../../../../infrastructure/i18n/src/assets/i18n/${lang === 'en' ? 'en' : 'bg'}.json`,
    );
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
    return of(JSON.parse(readFileSync(file, 'utf8')) as Translation);
  }
}

/** The loyalty fixtures' people: Георги books, Мартин comes along. */
const GEORGI = 'dev-client-1';
const MARTIN = 'dev-client-2';

/** Monday 28 September 2026, 12:40 in Sofia — the loyalty fixtures' today. */
const CARD_NOW_MS = utcMs('2026-09-28T12:40:00+03:00');

/** Георги's client record (D29), as the card resolves it through `CUSTOMER_PORTS`. */
const GEORGI_RECORD: Customer = {
  id: customerOf(CoreUserId.of(GEORGI)),
  userId: CoreUserId.of(GEORGI),
  displayName: 'Георги Петров',
  phone: null,
  email: null,
  searchName: 'георги петров',
  searchPrefixes: [],
  createdAtUtcMs: utcMs('2025-03-01T10:00:00+02:00'),
  customerOrigin: CustomerOrigin.Registration,
  ...WriteProvenance.NONE,
  ...ErasureLifecycle.none(),
  ...CustomerPhotoConsent.NONE,
};

/** Мартин's client record (D29): the card resolves every account holder's loyalty through his record. */
const MARTIN_RECORD: Customer = {
  ...GEORGI_RECORD,
  id: customerOf(CoreUserId.of(MARTIN)),
  userId: CoreUserId.of(MARTIN),
  displayName: 'Мартин Илиев',
  searchName: 'мартин илиев',
};

/**
 * A holder's loyalty (`loyaltyAccountFixtures`), keyed by the record the
 * card resolves for him here (`customerOf`, the fixture hash): only the
 * record id moves, every figure and row is the stored one.
 */
function cardLoyaltyOf(
  holder: LoyaltyClientFixture,
  record: Customer,
): LoyaltyClientFixture {
  const customerId = record.id;
  return {
    ...holder,
    customerId,
    account: { ...holder.account, id: customerId, customerId },
    clientJournal: holder.clientJournal.map((entry): JournalEntry => ({
      ...entry,
      customerId,
    })),
  };
}

/** The two holders' loyalty, as the card reads it (the legacy seeded readers held both). */
const CARD_LOYALTY: readonly LoyaltyClientFixture[] = [
  cardLoyaltyOf(loyaltyAccountFixtures.georgi, GEORGI_RECORD),
  cardLoyaltyOf(loyaltyAccountFixtures.martin, MARTIN_RECORD),
];

/** Георги's last worked visit: a fade with Нико on 4 September — what «Повтори» repeats. */
function georgiLastVisit(): Appointment {
  const day = unwrapOk(LocalDate.parse('2026-09-04'));
  const startMinutes = unwrapOk(MinuteOfDay.of(10 * 60));
  const start = unwrapOk(
    ZonedTimeSystem.toUtc(day, startMinutes, FIXTURE_TIME_ZONE),
  );
  const seat = seatFixture({
    seatId: SeatId.of('seat-georgi-last'),
    serviceId: ServiceId.of('fade'),
    barberId: BarberId.of('niko'),
    startMinutes,
    terms: Seat.termsOf(termsFixture(2800, 45), null),
    occupant: SeatOccupant.account(
      CoreUserId.of(GEORGI),
      GEORGI_RECORD.id,
      SubjectRelationship.Self,
    ),
    outcome: SeatOutcome.worked(UtcEpochMs.plusMs(start, 45 * 60_000)),
  });
  return appointmentFixture({
    id: AppointmentId.of('appt-georgi-last'),
    locationId: LocationId.of('loc-center'),
    seats: [seat],
    localDate: day,
    startMinutes,
    endMinutes: unwrapOk(EndMinute.of(Seat.endMinutes(seat))),
    utcEpochMs: start,
    barberIds: [seat.barberId],
    busyKeys: [BusyKey.of(seat.barberId, day)],
    ownerUserId: CoreUserId.of(GEORGI),
    ownerCustomerId: GEORGI_RECORD.id,
    subjectUserIds: [CoreUserId.of(GEORGI)],
    subjectCustomerIds: [GEORGI_RECORD.id],
    bookedAtUtcMs: start,
    lifecycle: BookingLifecycle.complete(UtcEpochMs.plusMs(start, 45 * 60_000)),
  });
}

/** A past cut of Георги's, from another visit — the card's photo rail. */
const PAST_CUT: AppointmentPhoto = {
  id: AppointmentPhotoId.of('cut-1'),
  appointmentId: AppointmentId.of('appt-georgi-last'),
  barberId: BarberId.of('niko'),
  clientCustomerId: GEORGI_RECORD.id,
  clientLabel: 'Георги Петров',
  takenByUserId: CoreUserId.of('dev-staff-ivan'),
  takenAtUtcMs: utcMs('2026-09-04T08:10:00.000Z'),
  path: 'appointmentPhotos/appt-georgi-last/cut-1',
  url: 'https://example.test/cuts/cut-1.jpg',
  width: 1100,
  height: 1400,
  photoOrigin: PhotoOrigin.Shot,
  label: null,
};

/** Георги's held reward — the discount page's own coupon, and the card's ready ticket. */
const GEORGI_GRANT = {
  grantId: CouponGrantId.of('grant-georgi-punch'),
  couponId: 'coupon-punch-free-cut',
  label: 'Безплатно подстригване',
  value: { discountMethod: DiscountMethod.FreeService },
  exclusive: true,
  // A coupon tied to no occasion says so (OR-16: required, `null`).
  couponOccasion: null,
};

/**
 * Георги's birthday gift — the coupon says `birthday`, «−20 %», and it
 * lapses on 28 October: the one grant the birthday card carries (R2-D).
 */
const GEORGI_BIRTHDAY_GRANT = {
  grantId: 'grant-georgi-birthday',
  couponId: 'coupon-birthday',
  label: 'Рожден ден',
  value: { discountMethod: DiscountMethod.PercentOff, discountPercent: 20 },
  exclusive: true,
  couponOccasion: CouponOccasion.Birthday,
  expiresOn: '2026-10-28',
};

/** Георги's profile with his birthday TODAY (the fixtures' 28 September), 34 this year. */
function georgiBornToday(): User {
  return registeredUserFixture({
    id: CoreUserId.of(GEORGI),
    phone: E164.of('+359881234567'),
    firstName: 'Георги',
    lastName: 'Петров',
    birthDate: BirthDate.of('1992-09-28'),
  });
}

/** The accounts the card's port answers with — empty, as the live seat without a profile read. */
const profiles = new Map<CoreUserId, User>();

/** Георги's portrait, as the card's avatar read answers it. */
const GEORGI_FACE = 'https://example.test/avatars/georgi.jpg';

/**
 * The fade as the loyalty fixtures key it (`svc-fade`, the «Фейд» family's
 * subject): on the sheet's catalogue so the medal page's verb can name it.
 */
const FADE_OPTION: VisitEditorServiceOption = {
  id: 'svc-fade',
  serviceId: ServiceId.of('svc-fade'),
  variantId: null,
  label: 'Фейд',
  minutes: mins(45),
  priceLabel: '28,00 €',
  priceCents: cents(2800),
  currency: Currency.EUR,
};

const CARD_ROSTER = [
  { id: 'ivan', label: 'Иван', tone: 0, avatarSrc: null },
  { id: 'niko', label: 'Нико', tone: 1, avatarSrc: null },
];

describe('StaffVisitEditor — the client card (client.profile on)', () => {
  let fixture: ComponentFixture<StaffVisitEditor>;
  /** The sheet's scroller, as `ui-modal-sheet` wraps the editor. */
  let scroller: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StaffVisitEditor],
      providers: [
        // Every row at once; the staging has its own case.
        { provide: SHEET_STAGED, useValue: false },
        ...provideTransloco({
          config: {
            availableLangs: ['bg', 'en'],
            defaultLang: 'bg',
            fallbackLang: 'bg',
            missingHandler: { logMissingKey: false },
          },
          loader: CatalogueLoader,
        }),
        {
          provide: FLAGS_PORTS,
          useValue: memoryFlagsPorts([
            FlagName.ClientProfile,
            FlagName.LoyaltyPoints,
            FlagName.LoyaltyStreaks,
            FlagName.LoyaltyAchievements,
            FlagName.LoyaltyTiers,
          ]),
        },
        { provide: CLOCK_PORTS, useValue: memoryClockPorts(CARD_NOW_MS) },
        {
          // The card reads "today" in the default location's zone: the
          // fixture shop's, on `FIXTURE_TIME_ZONE`.
          provide: LOCATION_LOAD_PORTS,
          useValue: memoryLocationLoadPorts(
            memoryProgramsWorld({ locations: [locationFixture()] }),
          ),
        },
        {
          provide: DEFAULT_LOCATION_PORTS,
          useValue: memoryDefaultLocationPorts(locationFixture().id),
        },
        {
          provide: LOYALTY_ACCOUNT_READ_PORTS,
          useValue: memoryLoyaltyAccountReadPorts(
            memoryLoyaltyWorld(CARD_LOYALTY),
          ),
        },
        {
          provide: LOYALTY_CATALOG_READ_PORTS,
          useValue: memoryLoyaltyCatalogReadPorts(),
        },
        // Revision 3's two reads: the wallet's holdings and its feed, the
        // ledger page's rows (the same fixtures' voucher and journals).
        { provide: COUPON_VOUCHER_PORTS, useValue: memoryCouponVoucherPorts() },
        {
          provide: CLIENT_JOURNAL_PORTS,
          useValue: memoryClientJournalPorts(
            CARD_LOYALTY.flatMap((holder) => holder.clientJournal),
          ),
        },
        {
          // Every account holder's client record (D29): the card reads the
          // loyalty, as every other read, through it.
          provide: CUSTOMER_PORTS,
          useValue: memoryCustomerPorts([GEORGI_RECORD, MARTIN_RECORD]),
        },
        {
          provide: APPOINTMENT_READ_PORTS,
          useValue: memoryAppointmentReadPorts([georgiLastVisit()]),
        },
        {
          provide: APPOINTMENT_PHOTO_PORTS,
          useValue: memoryAppointmentPhotoPorts([PAST_CUT]),
        },
        {
          // The profile the birthday card reads a date of birth from: a
          // case puts one in `profiles`; everyone else has none.
          provide: PROFILE_PORTS,
          useValue: memoryProfilePorts(profiles),
        },
        {
          // Георги's portrait, found by the card — his seat carries no face,
          // as in the live seed, so the head's is the only one there is.
          provide: AVATAR_PORTS,
          useValue: memoryAvatarPorts(
            new Map([
              [
                CoreUserId.of(GEORGI),
                { url: GEORGI_FACE, path: `avatars/${GEORGI}` },
              ],
            ]),
          ),
        },
      ],
      errorOnUnknownElements: true,
      errorOnUnknownProperties: true,
    }).compileComponents();
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('bg');
    await firstValueFrom(transloco.selectTranslation('bg'));
    fixture = TestBed.createComponent(StaffVisitEditor);
    fixture.componentRef.setInput('uiMayEdit', true);
    fixture.componentRef.setInput('uiMayEditWhole', true);
    fixture.componentRef.setInput('uiMayCancel', true);
    fixture.componentRef.setInput('uiMayCancelWhole', true);
    scroller = document.createElement('div');
    scroller.className = 'modal-sheet__scroll';
    document.body.appendChild(scroller);
    scroller.appendChild(fixture.nativeElement as HTMLElement);
  });

  // jsdom has no `scrollIntoView`; «Постижения» lands its chip band with it
  // (revision 3, B3) in an animation frame. The stub keeps that landing from
  // throwing between cases and is taken down with the scroller.
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    scroller.remove();
    profiles.clear();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  /** Георги's 10:00 visit in Иван's chair — or a party, Георги booking for Мартин too. */
  function georgiVisit(party = false): VisitEditorVm {
    return visit({
      clientLabel: 'Георги Петров',
      clientUserId: CoreUserId.of(GEORGI),
      ...(party
        ? {
            people: [
              {
                id: draftPersonKey(GEORGI),
                label: 'Георги Петров',
                phone: '+359 88 123 4567',
                phoneHref: '+359881234567',
                meta: null,
                email: null,
              },
              {
                id: draftPersonKey(MARTIN),
                label: 'Мартин Илиев',
                phone: null,
                phoneHref: null,
                meta: null,
                email: null,
              },
            ],
            legs: visit().legs.map((leg, index) => ({
              ...leg,
              clientId: draftPersonKey(index === 0 ? GEORGI : MARTIN),
            })),
          }
        : {}),
    });
  }

  function render(vm: VisitEditorVm = georgiVisit()): HTMLElement {
    const ref = fixture.componentRef;
    ref.setInput('vm', vm);
    ref.setInput('uiServices', CATALOGUE);
    ref.setInput('uiBarbers', CARD_ROSTER);
    ref.setInput('uiOwnerUserId', CoreUserId.of(GEORGI));
    ref.setInput('uiGrants', [GEORGI_GRANT]);
    ref.setInput('uiViewer', {
      userId: CoreUserId.of('dev-staff-ivan'),
      roles: [Role.Barber],
    });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  /** Change detection, the reads that are due, the render hooks, again. */
  async function settle(): Promise<void> {
    fixture.detectChanges();
    for (let i = 0; i < 30; i += 1) {
      await new Promise((done) => setTimeout(done, 0));
    }
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const editor = () => fixture.componentInstance;
  const host = () => fixture.nativeElement as HTMLElement;
  const find = (testId: string) =>
    host().querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const pageKind = () =>
    find('staff-visit-page')?.getAttribute('data-visit-page');
  const child = <T>(type: Type<T>): T => {
    const found = fixture.debugElement.query(By.directive(type));
    expect(found).not.toBeNull();
    return found.componentInstance as T;
  };

  async function openCard(clientId = GEORGI): Promise<void> {
    find(`staff-visit-client-row-${clientId}`)?.click();
    await settle();
  }

  async function back(): Promise<void> {
    editor().pop();
    await settle();
  }

  it("mounts lib-client-card as the person's page: its h2 is the page's title, inside the headline", async () => {
    render();
    await openCard();
    expect(pageKind()).toBe('client');
    expect(editor().depth()).toBe(1);
    const card = host().querySelector('lib-client-card');
    expect(card).not.toBeNull();
    const title = host().querySelector('#staff-visit-page-title');
    expect(title?.tagName).toBe('H2');
    expect(title?.closest('ui-sheet-headline')).not.toBeNull();
    expect(card?.contains(title as Node)).toBe(true);
    expect(find('staff-visit-page')?.getAttribute('aria-labelledby')).toBe(
      'staff-visit-page-title',
    );
    // The flag-off stub is gone — its call row is the card's quick actions now.
    expect(find('staff-visit-client-call')).toBeNull();
    expect(find('staff-visit-client-meta')).toBeNull();
    // The bar names the person as the card does; the dock's ✓ is the way back.
    expect(editor().pageTitle()).toBe('Георги Петров');
    expect(editor().sheetTitle()).toBe('Георги Петров');
    expect(find('staff-visit-page-done')).not.toBeNull();
    // His modules came from the readers: the loyalty and the achievements.
    expect(find('client-loyalty-all')).not.toBeNull();
    expect(find('client-achievements-all')).not.toBeNull();
  });

  it('makes the module pages’ headings module headings: `uiHeaderProminence="increased"` on each page’s host reaches its headers (≙ `.headerProminence` on a container)', async () => {
    render();
    /** What the page's own headings resolved: a list's label inside it
     *  (the activity list, a medal family) names `standard` itself. */
    const prominences = (page: string) => {
      const headers = Array.from(
        host().querySelectorAll<HTMLElement>(`${page} ui-section-header`),
      ).filter(
        (h) =>
          h.closest('lib-activity-list, lib-achievement-category') === null,
      );
      expect(headers.length).toBeGreaterThan(0);
      return [
        ...new Set(
          headers.map((h) => h.getAttribute('data-header-prominence')),
        ),
      ];
    };

    await openCard();
    expect(prominences('lib-client-card')).toEqual(['increased']);

    child(ClientCard).openLoyalty.emit(null);
    await settle();
    expect(prominences('lib-client-loyalty')).toEqual(['increased']);
    await back();

    child(ClientCard).openAchievements.emit();
    await settle();
    expect(prominences('lib-client-achievements')).toEqual(['increased']);
    child(ClientAchievementsPage).openRecords.emit();
    await settle();
    expect(prominences('lib-client-records')).toEqual(['increased']);
    await back();
    await back();

    child(ClientCard).openMedal.emit('series-visits');
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    expect(prominences('lib-achievement-detail')).toEqual(['increased']);
  });

  it('hands a walk-in’s card the RECORD id the pick or the seat carried, and a typed guest’s none (S-WS-F, S-RU-15)', async () => {
    const walkInId = CustomerId.of('cus_7070707070707070707a');
    const walkInKey = draftPersonKey(`guest-${walkInId}`);
    const typedKey = draftPersonKey('guest-1');
    render(
      visit({
        clientLabel: 'Иво',
        people: [
          {
            id: walkInKey,
            label: 'Иво',
            phone: null,
            phoneHref: null,
            meta: null,
            email: null,
            noAccount: true,
            customerId: walkInId,
          },
          {
            id: typedKey,
            label: 'Петър',
            phone: null,
            phoneHref: null,
            meta: null,
            email: null,
          },
        ],
        legs: visit().legs.map((leg, index) => ({
          ...leg,
          clientId: index === 0 ? walkInKey : typedKey,
        })),
      }),
    );
    const store = fixture.debugElement.injector.get(ClientCardStore);

    await openCard(walkInKey);
    expect(pageKind()).toBe('client');
    expect(store.customerId()).toBe(walkInId);
    await back();

    await openCard(typedKey);
    expect(pageKind()).toBe('client');
    expect(store.customerId()).toBeNull();
  });

  it('pushes the card’s pages two, three and four deep — and at the cap a push replaces the top page', async () => {
    render();
    await openCard();
    child(ClientCard).openAchievements.emit();
    await settle();
    expect(pageKind()).toBe('clientAchievements');
    expect(editor().depth()).toBe(2);
    expect(host().getAttribute('data-depth')).toBe('2');
    expect(editor().pageTitle()).toBe('Постижения');
    expect(host().querySelector('#staff-visit-page-title')?.tagName).toBe('H2');

    child(ClientAchievementsPage).openScope.emit({
      achievementScope: AchievementScope.Archive,
    });
    await settle();
    expect(pageKind()).toBe('achievementCategory');
    expect(editor().depth()).toBe(3);
    expect(child(AchievementCategoryPage).scope()).toEqual({
      achievementScope: AchievementScope.Archive,
    });

    child(AchievementCategoryPage).openScope.emit({
      achievementScope: AchievementScope.Season,
      seasonId: SeasonId.of('season-2026-summer'),
    });
    await settle();
    expect(editor().depth()).toBe(4);
    expect(child(AchievementCategoryPage).scope()).toEqual({
      achievementScope: AchievementScope.Season,
      seasonId: 'season-2026-summer',
    });

    // A fifth page would be too deep: the family REPLACES the season…
    child(AchievementCategoryPage).openMedal.emit('series-2026-summer-track');
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    expect(editor().depth()).toBe(4);
    expect(host().getAttribute('data-depth')).toBe('4');
    expect(child(AchievementDetailPage).seriesId()).toBe(
      'series-2026-summer-track',
    );

    // …so ‹ lands on the archive the season was opened from.
    await back();
    expect(editor().depth()).toBe(3);
    expect(child(AchievementCategoryPage).scope()).toEqual({
      achievementScope: AchievementScope.Archive,
    });
    await back();
    expect(pageKind()).toBe('clientAchievements');
    await back();
    expect(pageKind()).toBe('client');
    expect(editor().depth()).toBe(1);
  });

  it("a related medal replaces the family's page — same depth, same way back", async () => {
    render();
    await openCard();
    child(ClientCard).openMedal.emit('series-visits');
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    expect(editor().depth()).toBe(2);

    child(AchievementDetailPage).openMedal.emit('series-tenure');
    await settle();
    expect(editor().depth()).toBe(2);
    expect(child(AchievementDetailPage).seriesId()).toBe('series-tenure');

    await back();
    expect(pageKind()).toBe('client');
    expect(editor().depth()).toBe(1);
  });

  it('‹ lands back after the render: the scroll restored, the focus on the tile that pushed', async () => {
    render();
    await openCard();
    // The barber has read down the card to the loyalty module.
    scroller.scrollTop = 240;
    find('client-loyalty-all')?.click();
    await settle();
    expect(pageKind()).toBe('clientLoyalty');
    expect(child(ClientLoyaltyPage).anchor()).toBeNull();
    // A page opens at its own top.
    expect(scroller.scrollTop).toBe(0);
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'staff-visit-page',
    );

    await back();
    expect(pageKind()).toBe('client');
    expect(scroller.scrollTop).toBe(240);
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'client-loyalty-all',
    );
  });

  it('an anchored push lands on its section: the heading keeps the focus the page gave it, not the container (§2.3)', async () => {
    render();
    await openCard();
    // The built `stamps` anchor is one of the wallet's (`WalletAnchor`,
    // G1-4): the stamp cards live in «В портфейла», so the page lands on
    // that section's heading (B2's mapping), handed through unchanged.
    child(ClientCard).openLoyalty.emit('stamps');
    await settle();
    expect(pageKind()).toBe('clientLoyalty');
    expect(child(ClientLoyaltyPage).anchor()).toBe('stamps');
    expect(document.activeElement?.tagName).toBe('H3');
    expect(document.activeElement?.id).toBe('staff-visit-page-title-wallet');
    // Later renders leave it there.
    await settle();
    expect(document.activeElement?.id).toBe('staff-visit-page-title-wallet');
  });

  it('keeps one title role per page: the person at `title`, the wallet named by the bar from rest, the discount page the sheet’s large title from the wallet’s «Използвай» and from the ladder alike (§5.3, DV7 fallback)', async () => {
    render();
    await openCard();
    const title = () => host().querySelector('#staff-visit-page-title');
    // The person is the hero's one head at `title` — 28/700, centred (R2-C).
    expect(title()?.getAttribute('data-font')).toBe('title');
    expect(editor().pageHasNoLargeTitle()).toBe(false);
    child(ClientCard).openLoyalty.emit(null);
    await settle();
    // THE ALWAYS-TITLED WALLET (§5.3): the pass stands straight under the
    // bar, so no large title scrolls under it — the h2 is for assistive
    // tech alone, the bar names the page from rest (the photo's rule), and
    // the body asks the sheet for the tight fade: the pass under a crisp edge.
    expect(pageKind()).toBe('clientLoyalty');
    expect(title()?.tagName).toBe('H2');
    expect(title()?.getAttribute('data-testid')).toBe('rewards-title');
    expect(title()?.hasAttribute('data-font')).toBe(false);
    expect(editor().pageHasNoLargeTitle()).toBe(true);
    expect(editor().pageTitle()).toBe('Лоялност');
    expect(editor().sheetTitle()).toBe('Лоялност');
    expect(
      host()
        .querySelector('lib-client-loyalty')
        ?.getAttribute('data-sheet-fade'),
    ).toBe('tight');
    // «Използвай» — one ready ticket — puts the grant on the bill and opens
    // the discount page: a large title again, the bar waiting for it.
    find('rewards-action-use')?.click();
    await settle();
    expect(pageKind()).toBe('discount');
    expect(title()?.getAttribute('data-font')).toBe('largeTitle');
    expect(editor().pageHasNoLargeTitle()).toBe(false);

    // The same page from the ladder's discount row: the same title role.
    find('staff-visit-page-done')?.click();
    await settle();
    expect(editor().depth()).toBe(0);
    find('staff-visit-discount-row')?.click();
    await settle();
    expect(pageKind()).toBe('discount');
    expect(title()?.getAttribute('data-font')).toBe('largeTitle');
  });

  it('✓ unwinds the whole stack to the visit, scrolled where it was, the focus on the person’s row', async () => {
    render();
    scroller.scrollTop = 180;
    await openCard();
    expect(scroller.scrollTop).toBe(0);
    child(ClientCard).openLoyalty.emit('stamps');
    await settle();
    expect(child(ClientLoyaltyPage).anchor()).toBe('stamps');
    expect(editor().depth()).toBe(2);
    child(ClientLoyaltyPage).openReward.emit(GEORGI_GRANT.grantId);
    await settle();
    expect(pageKind()).toBe('discount');
    expect(editor().depth()).toBe(3);

    find('staff-visit-page-done')?.click();
    await settle();
    expect(editor().depth()).toBe(0);
    expect(find('staff-visit-page')).toBeNull();
    expect(find('staff-visit-root')).not.toBeNull();
    expect(scroller.scrollTop).toBe(180);
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      `staff-visit-client-row-${GEORGI}`,
    );
  });

  it('client → «Лоялност» → discount → scan comes back to «Лоялност»: the replace keeps the chain', async () => {
    render();
    fixture.componentRef.setInput('uiScan', true);
    await openCard();
    child(ClientCard).openLoyalty.emit('catalog');
    await settle();
    expect(child(ClientLoyaltyPage).anchor()).toBe('catalog');
    child(ClientLoyaltyPage).openReward.emit(GEORGI_GRANT.grantId);
    await settle();
    expect(pageKind()).toBe('discount');
    expect(editor().depth()).toBe(3);

    // The camera takes the discount page's place — the same depth.
    find('staff-visit-discount-scan')?.click();
    await settle();
    expect(pageKind()).toBe('scan');
    expect(editor().depth()).toBe(3);
    // A code read comes back to the discount page, still three deep.
    const scanner = fixture.debugElement.query(By.directive(UiCodeScanner))
      .componentInstance as UiCodeScanner;
    scanner.uiDetected.emit('gift2025');
    await settle();
    expect(pageKind()).toBe('discount');
    expect(editor().depth()).toBe(3);

    // ‹ walks the chain as it was: «Лоялност» (its anchor spent — the
    // return does not scroll to the section again), then the person.
    await back();
    expect(pageKind()).toBe('clientLoyalty');
    expect(editor().depth()).toBe(2);
    expect(child(ClientLoyaltyPage).anchor()).toBeNull();
    await back();
    expect(pageKind()).toBe('client');
  });

  it('opens a past cut read-only: its date as the title, ✓ in the dock and no «Изтрий снимката»', async () => {
    render();
    await openCard();
    // The card names itself in a large title; the bar waits for it.
    expect(editor().pageHasNoLargeTitle()).toBe(false);
    child(ClientCard).openPhoto.emit(PAST_CUT.id);
    await settle();
    expect(pageKind()).toBe('photo');
    expect(editor().depth()).toBe(2);
    expect(find('staff-visit-photo-page')).not.toBeNull();
    expect(find('staff-visit-photo-remove')).toBeNull();
    expect(find('staff-visit-page-done')).not.toBeNull();
    // The date as the card words it (R59), in the bar and the page's h2.
    expect(editor().pageTitle()).toBe('4.09');
    expect(
      host().querySelector('#staff-visit-page-title')?.textContent,
    ).toContain('4.09');
    // The h2 is for assistive tech alone, so the bar shows the date from
    // rest (§3.7): the shell's inline-title mode, not a scroll's collapse.
    expect(editor().pageHasNoLargeTitle()).toBe(true);
    // The chair and the person, as the sheet's own photo page names them.
    expect(find('staff-visit-photo-chair')?.textContent).toContain('Нико');
    expect(find('staff-visit-photo-client')?.textContent).toContain(
      'Георги Петров',
    );
    // With the face the card's head showed a push ago, not his initials.
    expect(
      find('staff-visit-photo-client-row')
        ?.querySelector('[uileading] ui-avatar img')
        ?.getAttribute('src'),
    ).toBe(GEORGI_FACE);
    // «Снимано» says the time alone — the bar already names the day.
    expect(find('staff-visit-photo-when')?.textContent?.trim()).toBe('11:10');

    find('staff-visit-page-done')?.click();
    await settle();
    expect(editor().depth()).toBe(0);
  });

  it('«Повтори» puts the last visit’s services on the person, goes back to the visit and says so once', async () => {
    render();
    await openCard();
    const last: readonly VisitLeg[] = georgiLastVisit().seats.map((seat) => ({
      seatId: seat.seatId,
      serviceId: seat.serviceId,
      variantId: seat.variantId,
      barberId: seat.barberId,
      durationMinutes: seat.durationMinutes,
    }));
    child(ClientCard).repeatLast.emit(last);
    await settle();

    expect(editor().depth()).toBe(0);
    // Георги's cut and beard became the fade — in this visit's chair.
    const commits: VisitEditorCommit[] = [];
    editor().committed.subscribe((commit) => commits.push(commit));
    find('staff-visit-save')?.click();
    expect(
      commits[0]?.legs.map((leg) => [
        leg.serviceId,
        leg.barberId,
        leg.durationMinutes,
      ]),
    ).toEqual([['fade', 'ivan', 45]]);
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      `staff-visit-client-row-${GEORGI}`,
    );

    // The polite region speaks once the focus has landed.
    await new Promise((done) => setTimeout(done, 200));
    fixture.detectChanges();
    expect(find('staff-visit-announce')?.getAttribute('role')).toBe('status');
    expect(find('staff-visit-announce')?.textContent?.trim()).toBe(
      'Взехме услугите от 4 септември.',
    );
  });

  it('says the last visit’s day in `en-GB` in English, never the raw language’s order (BUG-7)', async () => {
    const transloco = TestBed.inject(TranslocoService);
    transloco.setActiveLang('en');
    await firstValueFrom(transloco.selectTranslation('en'));
    render();
    await openCard();
    const last: readonly VisitLeg[] = georgiLastVisit().seats.map((seat) => ({
      seatId: seat.seatId,
      serviceId: seat.serviceId,
      variantId: seat.variantId,
      barberId: seat.barberId,
      durationMinutes: seat.durationMinutes,
    }));
    child(ClientCard).repeatLast.emit(last);
    await settle();
    await new Promise((done) => setTimeout(done, 200));
    fixture.detectChanges();
    expect(find('staff-visit-announce')?.textContent).toContain('4 September');
    expect(find('staff-visit-announce')?.textContent).not.toContain(
      'September 4',
    );
  });

  it('offers no «Махни от посещението» to the only person holding a stored seat (BUG-1)', async () => {
    render(georgiVisit());
    await openCard(GEORGI);
    expect(find('client-remove')).toBeNull();
    // The door behind the row: he stays, and the sheet stays where it is.
    child(ClientCard).removeClient.emit();
    await settle();
    expect(draftOfSheet(editor()).clients.map((client) => client.id)).toEqual([
      GEORGI,
    ]);
    expect(editor().depth()).toBeGreaterThan(0);
  });

  it('«Махни от посещението» runs the one rule for a person leaving, and lands on the next person', async () => {
    render(georgiVisit(true));
    await openCard(MARTIN);
    expect(find('client-remove')).not.toBeNull();
    child(ClientCard).removeClient.emit();
    await settle();
    expect(editor().depth()).toBe(0);
    expect(find(`staff-visit-client-row-${MARTIN}`)).toBeNull();
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      `staff-visit-client-row-${GEORGI}`,
    );
    // He left with his service (`withoutClient`): only Георги's cut stays.
    const commits: VisitEditorCommit[] = [];
    editor().committed.subscribe((commit) => commits.push(commit));
    find('staff-visit-save')?.click();
    expect(commits[0]?.clients.map((client) => client.id)).toEqual([GEORGI]);
    expect(commits[0]?.legs.map((leg) => leg.serviceId)).toEqual(['cut']);
  });

  it("shows the booker's ready ticket and never a companion's — the visit can spend only the booker's rewards", async () => {
    render(georgiVisit(true));
    await openCard(GEORGI);
    expect(find('client-reward-ready')).not.toBeNull();
    // The name already says the rule: the ticket is the name alone, no
    // value line to repeat it (§3.1 E, WP7 review r6). It is named by what
    // it prints, the title and the call, never an aria-label (WCAG 2.5.3).
    expect(find('client-reward-ready')?.hasAttribute('aria-label')).toBe(false);
    expect(
      find('client-reward-ready')?.querySelector('.ui-coupon-card__title')
        ?.textContent,
    ).toContain('Безплатно подстригване');
    expect(
      find('client-reward-ready')?.querySelector('.ui-coupon-card__value'),
    ).toBeNull();
    find('staff-visit-page-done')?.click();
    await settle();

    await openCard(MARTIN);
    expect(pageKind()).toBe('client');
    expect(find('client-reward-ready')).toBeNull();
    // Nor does his card reach the discount page through a reward.
    child(ClientCard).openReward.emit(GEORGI_GRANT.grantId);
    await settle();
    expect(pageKind()).toBe('client');
    expect(editor().depth()).toBe(1);
  });

  /** The discount page's own card for Георги's grant, and whether it stands applied. */
  const grantCard = () =>
    find(`staff-visit-discount-grant-${GEORGI_GRANT.grantId}`);

  it('client-reward-ready → the discount page lists the grant as applied: «Използвай» does what it says, once (WP7 review r5)', async () => {
    render();
    await openCard();
    const ticket = find('client-reward-ready');
    expect(ticket?.textContent).toContain('Използвай');
    ticket?.click();
    await settle();
    expect(pageKind()).toBe('discount');
    expect(editor().depth()).toBe(2);
    // «Приложени» names it — never «Няма» after a «Използвай».
    expect(find('staff-visit-discount-lines-value')?.textContent).toContain(
      'Безплатно подстригване',
    );
    expect(
      find('staff-visit-discount-lines-row')?.hasAttribute('disabled'),
    ).toBe(false);
    // Its own card is stamped, «Премахни» where the call stood: nothing
    // on the page asks «Използвай» for it again.
    expect(grantCard()?.tagName).toBe('ARTICLE');
    expect(grantCard()?.hasAttribute('data-applied')).toBe(true);
    expect(grantCard()?.textContent).not.toContain('Използвай');
    expect(
      find(`staff-visit-discount-grant-${GEORGI_GRANT.grantId}-remove`),
    ).not.toBeNull();

    // ‹: the ticket STANDS where it stood, stamped, «Премахни» where
    // «Използвай» stood — the discount page's own applied card — and
    // takes the focus (WP7 review r6: it used to vanish).
    await back();
    expect(pageKind()).toBe('client');
    const stamped = find('client-reward-ready');
    expect(stamped?.tagName).toBe('ARTICLE');
    expect(stamped?.hasAttribute('data-applied')).toBe(true);
    expect(stamped?.textContent).not.toContain('Използвай');
    expect(stamped?.getAttribute('aria-label')).toBe(
      'Безплатно подстригване, с това посещение',
    );
    expect(find('client-reward-ready-remove')?.textContent?.trim()).toBe(
      'Премахни',
    );
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'client-reward-ready',
    );

    // Used on the visit: the save carries it.
    find('staff-visit-page-done')?.click();
    await settle();
    const commits: VisitEditorCommit[] = [];
    editor().committed.subscribe((commit) => commits.push(commit));
    find('staff-visit-save')?.click();
    expect(commits[0]).toMatchObject({
      discounts: [
        { discountSource: DiscountSource.Grant, grantId: GEORGI_GRANT.grantId },
      ],
    });
  });

  it('«Лоялност»’s «Използвай» disc uses the grant; «Премахни» on the page gives it back — the ticket static again, the disc back, ‹ on the page (§2.2.3)', async () => {
    render();
    await openCard();
    child(ClientCard).openLoyalty.emit(null);
    await settle();
    // One ready ticket: the DISC is the verb, said once on the page; the
    // ticket in the holdings is static, with no call of its own.
    const ticket = `rewards-ready-${GEORGI_GRANT.grantId}`;
    expect(find(ticket)?.tagName).toBe('ARTICLE');
    expect(find(ticket)?.textContent).not.toContain('Използвай');
    find('rewards-action-use')?.click();
    await settle();
    expect(pageKind()).toBe('discount');
    expect(editor().depth()).toBe(3);
    expect(grantCard()?.hasAttribute('data-applied')).toBe(true);

    // Taken off again on the page: offered again, where it was.
    find(`staff-visit-discount-grant-${GEORGI_GRANT.grantId}-remove`)?.click();
    await settle();
    expect(grantCard()?.tagName).toBe('BUTTON');
    expect(find('staff-visit-discount-lines-value')?.textContent).toContain(
      'Няма',
    );
    await back();
    expect(pageKind()).toBe('clientLoyalty');
    // The ticket stands static where it stood and the disc is back. A
    // static article cannot take the focus, so the landing falls to the page.
    expect(find(ticket)).not.toBeNull();
    expect(find(`${ticket}-remove`)).toBeNull();
    expect(find('rewards-action-use')).not.toBeNull();
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'staff-visit-page',
    );
  });

  it('a stamped ticket’s «Премахни» takes the grant off the bill where it stands — offered again, focused — on the glance and on «Лоялност» (WP7 review r6)', async () => {
    render();
    await openCard();
    find('client-reward-ready')?.click();
    await settle();
    await back();
    expect(find('client-reward-ready')?.tagName).toBe('ARTICLE');

    // The discount page's own way off, from the card.
    find('client-reward-ready-remove')?.click();
    await settle();
    const offered = find('client-reward-ready');
    expect(offered?.tagName).toBe('BUTTON');
    expect(offered?.textContent).toContain('Използвай');
    expect(document.activeElement).toBe(offered);
    expect(pageKind()).toBe('client');

    // «Лоялност»: its disc uses the ticket, which stands stamped on ‹ and
    // takes the focus; «Премахни» gives the disc back, focused — the verb
    // that returns where the call stood (§2.2.4).
    const ticket = `rewards-ready-${GEORGI_GRANT.grantId}`;
    child(ClientCard).openLoyalty.emit(null);
    await settle();
    find('rewards-action-use')?.click();
    await settle();
    expect(pageKind()).toBe('discount');
    await back();
    expect(pageKind()).toBe('clientLoyalty');
    expect(find(ticket)?.tagName).toBe('ARTICLE');
    expect(find(ticket)?.hasAttribute('data-applied')).toBe(true);
    expect(document.activeElement?.getAttribute('data-testid')).toBe(ticket);
    // On the bill: nothing left to use.
    expect(find('rewards-action-use')).toBeNull();
    find(`${ticket}-remove`)?.click();
    await settle();
    expect(find(ticket)?.hasAttribute('data-applied')).toBe(false);
    expect(find(`${ticket}-remove`)).toBeNull();
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'rewards-action-use',
    );

    // Nothing on the bill: the ladder's row reads «Няма» again.
    find('staff-visit-page-done')?.click();
    await settle();
    expect(find('staff-visit-discount-row-value')?.textContent?.trim()).toBe(
      'Няма',
    );
  });

  /* ── Revision 3 (§5): the two new leaves, the wallet's three verbs, the dock's verb ── */

  it('«История» on the wallet pushes the ledger «Движение» three deep — a leaf named by the bar, ✓ back to the visit, ‹ on the disc (§5.1)', async () => {
    render();
    await openCard();
    child(ClientCard).openLoyalty.emit(null);
    await settle();
    find('rewards-action-history')?.click();
    await settle();
    expect(pageKind()).toBe('clientLedger');
    expect(editor().depth()).toBe(3);
    expect(host().getAttribute('data-depth')).toBe('3');
    expect(child(ClientLedgerPage).titleId()).toBe('staff-visit-page-title');
    const title = host().querySelector('#staff-visit-page-title');
    expect(title?.tagName).toBe('H2');
    expect(title?.getAttribute('data-testid')).toBe('ledger-title');
    expect(editor().pageTitle()).toBe('Движение');
    expect(editor().sheetTitle()).toBe('Движение');
    // A large title of its own: the bar waits for it, as on every page but
    // the wallet's and the photo's.
    expect(editor().pageHasNoLargeTitle()).toBe(false);
    // The dock: ✓ alone, and the focus on the container.
    expect(find('staff-visit-page-done')).not.toBeNull();
    expect(find('staff-visit-detail-add')).toBeNull();
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'staff-visit-page',
    );
    // The feed's rows came through the reader.
    expect(
      host().querySelector('[data-testid^="ledger-entry-"]'),
    ).not.toBeNull();

    // ‹ lands on the disc that pushed it.
    await back();
    expect(pageKind()).toBe('clientLoyalty');
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'rewards-action-history',
    );

    // «Всички ›» on the wallet's feed takes the same road…
    find('rewards-ledger-all')?.click();
    await settle();
    expect(pageKind()).toBe('clientLedger');
    expect(editor().depth()).toBe(3);
    // …and ✓ leaves the person altogether.
    find('staff-visit-page-done')?.click();
    await settle();
    expect(editor().depth()).toBe(0);
    expect(find('staff-visit-page')).toBeNull();
  });

  it('«Рекорди»: the glance’s line pushes the records page two deep, «Постижения»’s «Всички ›» three; ‹ lands on the control that pushed (§5.1)', async () => {
    render();
    await openCard();
    find('client-records-line')?.click();
    await settle();
    expect(pageKind()).toBe('clientRecords');
    expect(editor().depth()).toBe(2);
    expect(child(ClientRecordsPage).titleId()).toBe('staff-visit-page-title');
    const title = () => host().querySelector('#staff-visit-page-title');
    expect(title()?.tagName).toBe('H2');
    expect(title()?.getAttribute('data-testid')).toBe('records-title');
    expect(editor().pageTitle()).toBe('Рекорди');
    expect(editor().sheetTitle()).toBe('Рекорди');
    expect(editor().pageHasNoLargeTitle()).toBe(false);
    expect(find('staff-visit-page-done')).not.toBeNull();
    await back();
    expect(pageKind()).toBe('client');
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'client-records-line',
    );

    // From «Постижения»: three deep, back on its action.
    child(ClientCard).openAchievements.emit();
    await settle();
    find('achievements-records-all')?.click();
    await settle();
    expect(pageKind()).toBe('clientRecords');
    expect(editor().depth()).toBe(3);
    await back();
    expect(pageKind()).toBe('clientAchievements');
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'achievements-records-all',
    );
    // A record card pushes the same page; ✓ unwinds to the visit.
    child(ClientAchievementsPage).openRecords.emit();
    await settle();
    expect(pageKind()).toBe('clientRecords');
    find('staff-visit-page-done')?.click();
    await settle();
    expect(editor().depth()).toBe(0);
  });

  it('«Код» opens the discount page clean, three deep, the focus on the container — the booker’s wallet only (§5.2)', async () => {
    render(georgiVisit(true));
    await openCard(GEORGI);
    child(ClientCard).openLoyalty.emit(null);
    await settle();
    find('rewards-action-code')?.click();
    await settle();
    expect(pageKind()).toBe('discount');
    expect(editor().depth()).toBe(3);
    // Nothing applied, nothing typed: the code field is the page's first
    // control; no control is ever auto-focused.
    expect(find('staff-visit-discount-lines-value')?.textContent).toContain(
      'Няма',
    );
    expect(find('staff-visit-discount-code')).not.toBeNull();
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'staff-visit-page',
    );
    await back();
    expect(pageKind()).toBe('clientLoyalty');
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'rewards-action-code',
    );
    find('staff-visit-page-done')?.click();
    await settle();

    // A companion's wallet carries no «Код» — and its output, were it to
    // fire, opens nothing: only the booker's rewards are this visit's.
    await openCard(MARTIN);
    child(ClientCard).openLoyalty.emit(null);
    await settle();
    expect(pageKind()).toBe('clientLoyalty');
    expect(find('rewards-action-code')).toBeNull();
    expect(find('rewards-action-use')).toBeNull();
    child(ClientLoyaltyPage).openCode.emit();
    await settle();
    expect(pageKind()).toBe('clientLoyalty');
    expect(editor().depth()).toBe(2);
  });

  it('a medal’s «Всички ›» opens «Постижения» on its category chip; at the depth cap it replaces the family’s page, the way back kept (§5.2)', async () => {
    render();
    await openCard();
    child(ClientCard).openMedal.emit('series-svc-fade');
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    expect(editor().depth()).toBe(2);
    find('achievements-detail-related-all')?.click();
    await settle();
    expect(pageKind()).toBe('clientAchievements');
    expect(editor().depth()).toBe(3);
    expect(editor().pageTitle()).toBe('Постижения');
    // The page arrived on the chip: the body under the band is the category's.
    expect(find('achievements-body')?.getAttribute('data-chip')).toBe(
      'cat-mastery',
    );
    expect(find('achievements-chip-cat-mastery')).not.toBeNull();
    // ‹ walks back to the family, then to the person.
    await back();
    expect(pageKind()).toBe('achievementDetail');
    await back();
    expect(pageKind()).toBe('client');

    // The glance's «Всички ›» opens the collection WHOLE, whatever chip a
    // medal's page left behind.
    child(ClientCard).openAchievements.emit();
    await settle();
    expect(find('achievements-body')?.getAttribute('data-chip')).toBe('all');

    // From a scope's grid at the cap: the page REPLACES the family's, and ‹
    // lands on the scope it was opened from.
    child(ClientAchievementsPage).openScope.emit({
      achievementScope: AchievementScope.Archive,
    });
    await settle();
    child(AchievementCategoryPage).openMedal.emit('series-svc-fade');
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    expect(editor().depth()).toBe(4);
    child(AchievementDetailPage).openCategory.emit('cat-mastery');
    await settle();
    expect(pageKind()).toBe('clientAchievements');
    expect(editor().depth()).toBe(4);
    expect(find('achievements-body')?.getAttribute('data-chip')).toBe(
      'cat-mastery',
    );
    await back();
    expect(pageKind()).toBe('achievementCategory');
    expect(editor().depth()).toBe(3);
    expect(child(AchievementCategoryPage).scope()).toEqual({
      achievementScope: AchievementScope.Archive,
    });
  });

  it('the dock carries a medal page’s one verb: «Добави фейд» seats the service on the person, stays on the page, says so once and gives way to the ✓ (§5.2, DV-C)', async () => {
    render();
    fixture.componentRef.setInput('uiServices', [...CATALOGUE, FADE_OPTION]);
    await openCard();
    child(ClientCard).openMedal.emit('series-svc-fade');
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    const verb = find('staff-visit-detail-add');
    expect(verb?.tagName).toBe('BUTTON');
    expect(verb?.textContent?.trim()).toBe('Добави фейд');
    expect(verb?.getAttribute('aria-label')).toBe(
      'Добави Фейд към посещението',
    );
    expect(
      verb?.querySelector('ui-icon[data-name="action.add"]'),
    ).not.toBeNull();
    expect(verb?.closest('ui-sheet-action-bar')).not.toBeNull();
    // Hugged beside the ✓, and a long service name wraps inside it on a
    // narrow phone rather than pushing the ✓ off the edge. Beside the bar's
    // key action it stands on the bar's glass (R13).
    expect(verb?.getAttribute('data-button-style')).toBe('glass');
    expect(verb?.getAttribute('data-control-size')).toBe('large');
    expect(verb?.hasAttribute('data-multiline')).toBe(true);
    expect(verb?.classList.contains('staff-visit__detail-add')).toBe(true);
    // Beside the ✓, which stays; the body carries no verb of its own. The
    // ✓ is the bar's primary on the thumb rail, and the verb travels with
    // it there: the bar's Spacer stands before the two.
    expect(find('staff-visit-page-done')).not.toBeNull();
    expect(verb?.nextElementSibling).toBe(find('staff-visit-page-done'));
    expect(verb?.previousElementSibling?.tagName).toBe('UI-SPACER');
    // The ✓ keeps its disc beside a long verb: it is the bar's primary and
    // icon-only, which the bar holds at its square — it has no words to cut
    // (A.11, sheet-action-bar.css) — so the verb wraps instead (measured in
    // a browser beside «Добави оформяне на брада» at 320 and 330: 52 × 52).
    // jsdom lays nothing out; the sheet writes no rule of its own for it.
    const done = find('staff-visit-page-done');
    expect(done?.hasAttribute('data-primary-action')).toBe(true);
    expect(done?.hasAttribute('data-icon-only')).toBe(true);
    expect(
      readFileSync(
        resolve(
          __dirname,
          '../../../../working-hours/src/lib/editor-styles/staff-visit-editor.sections.css',
        ),
        'utf8',
      ),
    ).not.toContain('page-done');
    expect(
      host().querySelector(
        'lib-achievement-detail [data-testid="staff-visit-detail-add"]',
      ),
    ).toBeNull();
    expect(find('achievements-detail-this-visit')).toBeNull();

    verb?.click();
    await settle();
    // Still on the page; the button gave way and the ✓ took the focus; the
    // progress card says this visit counts.
    expect(pageKind()).toBe('achievementDetail');
    expect(editor().depth()).toBe(2);
    expect(find('staff-visit-detail-add')).toBeNull();
    expect(find('staff-visit-page-done')).not.toBeNull();
    expect(document.activeElement?.getAttribute('data-testid')).toBe(
      'staff-visit-page-done',
    );
    expect(find('achievements-detail-this-visit')).not.toBeNull();
    // The polite region speaks once the focus has landed.
    await new Promise((done) => setTimeout(done, 200));
    fixture.detectChanges();
    expect(find('staff-visit-announce')?.textContent?.trim()).toBe(
      'Добавихме фейд към посещението.',
    );

    // The leg is the draft's: «Запази» carries it, in this visit's chair,
    // beside what was there.
    find('staff-visit-page-done')?.click();
    await settle();
    const commits: VisitEditorCommit[] = [];
    editor().committed.subscribe((commit) => commits.push(commit));
    find('staff-visit-save')?.click();
    expect(commits[0]?.legs.map((leg) => leg.serviceId)).toEqual([
      'cut',
      'beard',
      'svc-fade',
    ]);
    expect(
      commits[0]?.legs.find((leg) => leg.serviceId === 'svc-fade'),
    ).toMatchObject({ barberId: 'ivan', durationMinutes: 45 });
  });

  it('draws ✓ alone on a medal page whose family is not about a service (§2.4)', async () => {
    render();
    fixture.componentRef.setInput('uiServices', [...CATALOGUE, FADE_OPTION]);
    await openCard();
    child(ClientCard).openMedal.emit('series-visits');
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    expect(find('staff-visit-detail-add')).toBeNull();
    expect(find('staff-visit-page-done')).not.toBeNull();
  });

  it('draws ✓ alone on a medal page of a visit that is gone: nothing can be seated on it (§2.4)', async () => {
    render({
      ...georgiVisit(),
      bookingStatus: BookingStatus.Cancelled,
      statusLabel: 'Отказан',
    });
    fixture.componentRef.setInput('uiServices', [...CATALOGUE, FADE_OPTION]);
    await openCard();
    child(ClientCard).openMedal.emit('series-svc-fade');
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    expect(find('staff-visit-detail-add')).toBeNull();
    expect(find('staff-visit-page-done')).not.toBeNull();
  });

  it('seats a companion’s counted service on the companion, in the visit’s chair (§2.4 party member)', async () => {
    render(georgiVisit(true));
    fixture.componentRef.setInput('uiServices', [...CATALOGUE, FADE_OPTION]);
    await openCard(MARTIN);
    child(ClientCard).openMedal.emit('series-svc-fade');
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    expect(find('staff-visit-detail-add')).not.toBeNull();
    find('staff-visit-detail-add')?.click();
    await settle();
    expect(pageKind()).toBe('achievementDetail');
    expect(find('staff-visit-detail-add')).toBeNull();
    find('staff-visit-page-done')?.click();
    await settle();
    const commits: VisitEditorCommit[] = [];
    editor().committed.subscribe((commit) => commits.push(commit));
    find('staff-visit-save')?.click();
    expect(
      commits[0]?.legs.find((leg) => leg.serviceId === 'svc-fade'),
    ).toMatchObject({
      clientId: MARTIN,
      barberId: 'ivan',
      durationMinutes: 45,
    });
    // Георги's own services stay his.
    expect(
      commits[0]?.legs
        .filter((leg) => leg.serviceId !== 'svc-fade')
        .map((leg) => leg.clientId),
    ).toEqual([GEORGI, MARTIN]);
  });

  /** A ticket's chip — its validity, or nothing. */
  const chipOf = (ticket: HTMLElement | null) =>
    ticket?.querySelector('.ui-coupon-card__detail')?.textContent?.trim() ??
    null;

  it('prints when a held reward lapses — «до 28.10» on the glance ticket and in the wallet, said in words to a reader — and no chip for one that never does (review 2: the editor handed no expiry)', async () => {
    render();
    fixture.componentRef.setInput('uiGrants', [
      { ...GEORGI_GRANT, expiresOn: '2026-10-28' },
    ]);
    await openCard();
    expect(chipOf(find('client-reward-ready'))).toBe('до 28.10');
    find('client-loyalty-all')?.click();
    await settle();
    const ticket = `rewards-ready-${GEORGI_GRANT.grantId}`;
    expect(chipOf(find(ticket))).toBe('до 28.10');
    expect(find(ticket)?.getAttribute('aria-label')).toContain(
      'важи до 28 октомври',
    );

    // The same grant with no end: the chip goes, the name says nothing of it.
    fixture.componentRef.setInput('uiGrants', [GEORGI_GRANT]);
    await settle();
    expect(find(ticket)).not.toBeNull();
    expect(chipOf(find(ticket))).toBeNull();
    expect(find(ticket)?.getAttribute('aria-label')).not.toContain('важи');
    await back();
    expect(chipOf(find('client-reward-ready'))).toBeNull();
  });

  it('carries the birthday gift ONCE: the birthday card prints it with its figure and validity, the glance ticket keeps the other reward, the wallet lists each grant once (R2-D, §2.1.2 c)', async () => {
    profiles.set(CoreUserId.of(GEORGI), georgiBornToday());
    render();
    fixture.componentRef.setInput('uiGrants', [
      { ...GEORGI_GRANT, expiresOn: '2026-12-31' },
      GEORGI_BIRTHDAY_GRANT,
    ]);
    await openCard();
    const gift = find('client-birthday-gift');
    expect(gift).not.toBeNull();
    expect(find('client-birthday-band')?.textContent).toContain(
      'Рожден ден · 34 г.',
    );
    // The figure as the editor's one formatter words it — the narrow
    // no-break space before the sign — and the chip under it.
    expect(
      gift?.querySelector('.ui-coupon-card__value')?.textContent?.trim(),
    ).toBe('−20 %');
    expect(chipOf(gift)).toBe('до 28.10');
    // The generic ticket never repeats the gift: one ticket, the punch
    // card's, with its own validity.
    const tickets = host().querySelectorAll(
      '[data-testid="client-reward-ready"]',
    );
    expect(tickets.length).toBe(1);
    expect(tickets[0]?.hasAttribute('aria-label')).toBe(false);
    expect(tickets[0]?.textContent).toContain('Безплатно подстригване');
    expect(tickets[0]?.textContent).not.toContain('Рожден ден');
    expect(chipOf(tickets[0] as HTMLElement)).toBe('до 31.12');

    // The wallet: no band, each grant one ticket, the soonest to lapse first.
    find('client-loyalty-all')?.click();
    await settle();
    expect(find('client-birthday-band')).toBeNull();
    const held = [
      ...host().querySelectorAll<HTMLElement>(
        '[data-testid^="rewards-ready-"]',
      ),
    ]
      .map((el) => el.getAttribute('data-testid'))
      .filter((id) => id !== null && !id.endsWith('-remove'));
    expect(held).toEqual([
      `rewards-ready-${GEORGI_BIRTHDAY_GRANT.grantId}`,
      `rewards-ready-${GEORGI_GRANT.grantId}`,
    ]);
    expect(chipOf(find(`rewards-ready-${GEORGI_BIRTHDAY_GRANT.grantId}`))).toBe(
      'до 28.10',
    );
  });

  it('the birthday gift’s «Премахни» takes it off the bill where it stands — the band’s gift offered again, focused, where no reward ticket stands (pass E, DEP-9)', async () => {
    profiles.set(CoreUserId.of(GEORGI), georgiBornToday());
    render();
    fixture.componentRef.setInput('uiGrants', [GEORGI_BIRTHDAY_GRANT]);
    await openCard();
    // The band carries the gift; the glance draws no reward ticket for it.
    expect(find('client-reward-ready')).toBeNull();
    find('client-birthday-gift')?.click();
    await settle();
    expect(pageKind()).toBe('discount');
    await back();
    expect(find('client-birthday-gift')?.tagName).toBe('ARTICLE');

    find('client-birthday-gift-remove')?.click();
    await settle();
    const offered = find('client-birthday-gift');
    expect(offered?.tagName).toBe('BUTTON');
    expect(document.activeElement).toBe(offered);
    expect(pageKind()).toBe('client');
  });
});

describe('nameSaysRule — whether a coupon’s name already says its rule', () => {
  it('hears the rule’s word in the name whatever its ending, in either language', () => {
    expect(
      nameSaysRule('Безплатно подстригване', 'Безплатна услуга', 'bg'),
    ).toBe(true);
    expect(
      nameSaysRule('Безплатно оформяне на брада', 'Безплатна услуга', 'bg'),
    ).toBe(true);
    expect(nameSaysRule('Free haircut', 'Free service', 'en')).toBe(true);
  });

  it('keeps the rule for a name that does not say it', () => {
    expect(nameSaysRule('Пето подстригване', 'Безплатна услуга', 'bg')).toBe(
      false,
    );
    expect(nameSaysRule('Fifth cut', 'Free service', 'en')).toBe(false);
    expect(nameSaysRule('Безплатно подстригване', '', 'bg')).toBe(false);
  });
});

describe('StaffVisitEditor · built in three stages', () => {
  beforeEach(async () => {
    // SHEET_STAGED at its default, as in the app.
    await TestBed.configureTestingModule({
      imports: [StaffVisitEditor],
      providers: [
        ...provideTestI18n(),
        { provide: CLOCK_PORTS, useValue: memoryClockPorts(EDITOR_NOW_MS) },
      ],
    }).compileComponents();
  });

  const nextFrame = () =>
    new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  it('keeps the dock stable while the services, interactive grid and remaining rows mount in order', async () => {
    const fixture = TestBed.createComponent(StaffVisitEditor);
    fixture.componentRef.setInput('uiMayEdit', true);
    fixture.componentRef.setInput('uiMayEditWhole', true);
    fixture.componentRef.setInput('uiMayCancel', true);
    fixture.componentRef.setInput('uiMayCancelWhole', true);
    fixture.componentRef.setInput('vm', visit());
    fixture.componentRef.setInput('uiServices', CATALOGUE);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const has = (testId: string) =>
      host.querySelector(`[data-testid="${testId}"]`) !== null;
    const twoFrames = async () => {
      await nextFrame();
      await nextFrame();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    // The tap's frame: the sheet's chrome and dock, an empty ladder.
    expect(has('staff-visit-root')).toBe(true);
    expect(has('staff-visit-total')).toBe(true);
    expect(has('staff-visit-add-client')).toBe(false);
    // The service choices arrive before the interactive calendar.
    await twoFrames();
    expect(has('staff-visit-add-service')).toBe(true);
    expect(has('staff-visit-frame')).toBe(false);
    await twoFrames();
    expect(has('staff-visit-frame')).toBe(true);
    expect(has('staff-visit-add-client')).toBe(true);
    expect(has('staff-visit-money')).toBe(false);
    expect(has('staff-visit-photos')).toBe(false);
    // Two more, the rows under the dock.
    await twoFrames();
    expect(has('staff-visit-money')).toBe(true);
    expect(has('staff-visit-photos')).toBe(true);

    // A pushed page and its pop rebuild the ladder whole, at once: the
    // scroll it restores may sit on these rows.
    (
      host.querySelector(
        '[data-testid="staff-visit-add-client"]',
      ) as HTMLElement
    ).click();
    fixture.detectChanges();
    expect(has('staff-visit-root')).toBe(false);
    fixture.componentInstance.pop();
    fixture.detectChanges();
    expect(has('staff-visit-money')).toBe(true);
  });
});
