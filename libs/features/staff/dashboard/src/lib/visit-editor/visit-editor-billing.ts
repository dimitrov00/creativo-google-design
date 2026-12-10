import {
  computed,
  linkedSignal,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import {
  AppliedDiscountId,
  type CouponGrantId,
  type GiftVoucherId,
  PriceCents,
  Tag,
  UtcEpochMs,
} from '@core/primitives';
import {
  Combinability,
  CouponValue,
  DiscountMethod,
  DiscountProvenance,
  DiscountSource,
  type Money,
  VoucherCode,
} from '@core/components';
import {
  BillingSystem,
  type DiscountInput,
  DiscountSystem,
  LocationScopeSystem,
  VoucherSystem,
} from '@core/systems';
import { formatCentsFigure } from '@creativo/ui/wall-clock';
import type { UiMapPin } from '@creativo/ui/controls';
import { isCodeScannerSupported } from '@creativo/ui/patterns';
import { parsePriceInput } from './price-input';
import {
  combinabilityOf,
  couponValueInBill,
  promiseOf,
} from './visit-editor-discount';
import {
  amountMarks,
  amountValueText,
  codeNoteOf,
  discountApplyVm,
  discountKindLabelOf,
  discountKindName,
  discountKindOptions,
  discountLineVm,
  discountRowName,
  discountSummaryVm,
  discountWhisper,
  dockBillVm,
  grantOfferVm,
  linesRowName,
  PERCENT_MARKS,
  percentValueText,
  promoOfferVm,
  tipPresetsVm,
  tipReadoutOf,
  tipRowName,
  tipTilesVm,
  voucherLineVm,
} from './visit-discount.presenter';
import {
  shopReadoutOf,
  shopRowName,
  shopViews,
} from './visit-editor.presenter';
import {
  type DiscountApplyVm,
  DiscountCodeState,
  DiscountKind,
  type DiscountSummaryVm,
  EditorPage,
  type EvaluatedBill,
  type OfferChoice,
  OfferSource,
  ShopView,
  TIP_AMOUNT_PREFIX,
  TipTile,
  type VisitEditorWords,
  type VisitWording,
} from './visit-editor.vm';
import type {
  EditorStackPage,
  PageArrival,
  VisitDraft,
  VisitEditorCodeResult,
  VisitEditorDiscount,
  VisitEditorGrantOption,
  VisitEditorPromoOption,
  VisitEditorShopOption,
  VisitEditorVm,
  VisitEditorVoucher,
} from './visit-editor.types';

/** The sum's ruler steps by half a euro, a euro a tick, five the taller. */
const AMOUNT_SLIDER_STEP_MINOR = 50;
const AMOUNT_SLIDER_TICK_MINOR = 100;
const AMOUNT_SLIDER_MAJOR_MINOR = 500;
/** The bento is four cells across: two large round-ups side by side, four regular tiles a row. */
export const TIP_TILE_COLUMNS = 4;

/** A line's identity on the ladder — the promise, never a stored id. */
export function discountKey(discount: VisitEditorDiscount): string {
  switch (discount.discountSource) {
    case DiscountSource.Grant:
      return `grant:${discount.grantId ?? ''}`;
    case DiscountSource.Code:
      return `code:${discount.code ?? ''}`;
    case DiscountSource.Manual:
      return 'manual';
  }
}

function instantAt(index: number): UtcEpochMs {
  return UtcEpochMs.plusMs(UtcEpochMs.EPOCH, index);
}

function codeDiscountOf(
  code: VoucherCode,
  label: string,
  value: CouponValue,
  exclusive: boolean,
): VisitEditorDiscount {
  return {
    ...DiscountProvenance.code(code),
    ...CouponValue.sliceOf(value),
    label,
    grantId: null,
    code,
    exclusive,
  };
}

function grantDiscountOf(
  grantId: CouponGrantId,
  label: string,
  value: CouponValue,
  exclusive: boolean,
): VisitEditorDiscount {
  return {
    ...DiscountProvenance.grant(grantId),
    ...CouponValue.sliceOf(value),
    label,
    grantId,
    code: null,
    exclusive,
  };
}

function manualDiscountOf(
  value: CouponValue.PercentOff | CouponValue.FixedAmount,
): VisitEditorDiscount {
  return {
    ...DiscountProvenance.manual(),
    ...CouponValue.sliceOf(value),
    label: 'manual',
    grantId: null,
    code: null,
    exclusive: false,
  };
}

export interface VisitEditorBillingDeps {
  readonly vm: Signal<VisitEditorVm>;
  readonly draft: WritableSignal<VisitDraft>;
  readonly page: Signal<EditorStackPage | null>;
  readonly isNew: Signal<boolean>;
  readonly gone: Signal<boolean>;
  readonly catalogueTotal: Signal<PriceCents | null>;
  readonly words: Signal<VisitEditorWords>;
  readonly wording: Signal<VisitWording>;
  readonly intlLocale: Signal<string>;
  readonly uiShops: Signal<readonly VisitEditorShopOption[]>;
  readonly uiGrants: Signal<readonly VisitEditorGrantOption[]>;
  readonly uiPromos: Signal<readonly VisitEditorPromoOption[]>;
  readonly uiPromoCode: Signal<VisitEditorCodeResult | null>;
  readonly uiMayDiscount: Signal<boolean>;
  readonly uiScan: Signal<boolean | null>;
  readonly push: (
    editorPage: EditorPage,
    subjectId: string | null,
    originTestId: string | null,
    arrival?: PageArrival,
  ) => void;
  readonly replace: (
    editorPage: EditorPage,
    subjectId: string | null,
    originTestId: string | null,
  ) => void;
  readonly openAtTop: (arrival?: PageArrival) => void;
  readonly focusLater: (selector: string) => void;
  readonly emitPromoCodeEntered: (code: string) => void;
}

export function createVisitEditorBilling(deps: VisitEditorBillingDeps) {
  function figureOf(cents: PriceCents): string {
    return formatCentsFigure(cents, deps.vm().currency, deps.intlLocale());
  }

  // ── Tip & Shop state ─────────────────────────────────────────────────

  const tipOpen = signal(false);
  const tipOtherOpen = signal(false);
  const tipCents = computed(() => deps.draft().tipCents);
  const tipPresets = computed(() =>
    tipPresetsVm(deps.vm().priceCents, deps.wording()),
  );
  const tipMatchesPreset = computed(() => {
    const cents = tipCents();
    return (
      cents !== null && tipPresets().some((preset) => preset.amount === cents)
    );
  });
  const tipTileId = computed<string>(() => {
    const cents = tipCents();
    if (tipOtherOpen()) return TipTile.Other;
    if (cents === null) return TipTile.None;
    return tipMatchesPreset() ? `${TIP_AMOUNT_PREFIX}${cents}` : TipTile.Other;
  });
  const tipIsCustom = computed(
    () => tipTileId() === TipTile.Other && tipCents() !== null,
  );
  const tipTiles = computed(() => tipTilesVm(tipPresets(), deps.words()));
  const tipCustomShown = computed(() => tipTileId() === TipTile.Other);
  const tipReadout = computed(() => tipReadoutOf(tipCents(), deps.wording()));
  const tipRowNameVm = computed(() => tipRowName(tipReadout(), deps.words()));
  const tipCustomCents = computed<PriceCents | null>(() =>
    tipIsCustom() ? tipCents() : null,
  );

  function setTip(cents: PriceCents | null): void {
    deps.draft.update((draft) =>
      draft.tipCents === cents ? draft : { ...draft, tipCents: cents },
    );
  }

  function toggleTip(): void {
    const open = !tipOpen();
    tipOtherOpen.set(open && tipCents() !== null && !tipMatchesPreset());
    tipOpen.set(open);
  }

  function foldTip(): void {
    tipOtherOpen.set(false);
    tipOpen.set(false);
    deps.focusLater('[data-testid="staff-visit-tip"]');
  }

  function pickTip(id: string): void {
    if (id === TipTile.None) {
      tipOtherOpen.set(false);
      setTip(null);
      return;
    }
    if (id === TipTile.Other) {
      if (tipMatchesPreset()) setTip(null);
      tipOtherOpen.set(true);
      deps.focusLater('#staff-visit-tip');
      return;
    }
    const preset = tipPresets().find((entry) => entry.id === id);
    if (preset) {
      tipOtherOpen.set(false);
      setTip(preset.amount);
    }
  }

  function setTipFromEntry(minor: number | null): void {
    const cents = minor === null || minor <= 0 ? null : PriceCents.of(minor);
    setTip(cents !== null && cents.ok ? cents.value : null);
  }

  // ── «Салон» selector ──────────────────────────────────────────────────

  const shopOpen = signal(false);
  const shopMapMounted = signal(false);
  const multiShop = computed(() =>
    LocationScopeSystem.isMultiShop(deps.uiShops().length),
  );
  const shop = computed<VisitEditorShopOption | null>(() => {
    const id = deps.draft().locationId;
    return deps.uiShops().find((entry) => entry.id === id) ?? null;
  });
  const shopReadout = computed(() => shopReadoutOf(shop(), deps.words()));
  const shopRowNameVm = computed(() =>
    shopRowName(shopReadout(), deps.words()),
  );
  const shopView = signal<ShopView>(ShopView.Map);
  const shopViewsVm = computed(() => shopViews(deps.words()));
  function setShopView(id: string): void {
    if (Tag.has(ShopView, id)) shopView.set(id);
  }
  const shopPins = computed<readonly UiMapPin[]>(() =>
    deps.uiShops().map((entry) => ({
      id: entry.id,
      lat: entry.lat,
      lng: entry.lng,
      label: entry.label,
    })),
  );
  function toggleShop(): void {
    const open = !shopOpen();
    if (open) shopMapMounted.set(true);
    shopOpen.set(open);
  }
  function pickShop(id: string): void {
    const chosen = deps.uiShops().find((entry) => entry.id === id);
    if (chosen === undefined) return;
    deps.draft.update((draft) => ({ ...draft, locationId: chosen.id }));
  }

  // ── Discounts, Vouchers & Evaluated Bill ─────────────────────────────

  const discountRowShown = computed(
    () => !deps.isNew() && !deps.gone() && deps.draft().legs.length > 0,
  );
  const tipRowShown = computed(() => !deps.isNew() && !deps.gone());
  const moneyShown = computed(() => discountRowShown() || tipRowShown());

  const codeDraft = signal('');
  const figureDraft = signal('');
  const discountKindPicked = signal<DiscountKind | null>(null);
  const discountKindMenu = signal(false);
  const scanAvailable = computed(
    () => deps.uiScan() ?? isCodeScannerSupported(),
  );
  const pendingCode = signal<string | null>(null);
  const codeState = signal<DiscountCodeState>(DiscountCodeState.Idle);
  const codeNote = computed(() => codeNoteOf(codeState(), deps.words()));
  const codeRefused = computed(
    () =>
      codeState() !== DiscountCodeState.Idle &&
      codeState() !== DiscountCodeState.Checking,
  );

  function settleCode(): void {
    pendingCode.set(null);
    codeState.set(DiscountCodeState.Idle);
  }

  const subtotalMoney = computed<Money | null>(() => {
    const vm = deps.vm();
    const cents = vm.priceCents;
    if (cents === null || cents <= 0) return null;
    return { amountCents: cents, currency: vm.currency };
  });

  function evaluate(discounts: readonly VisitEditorDiscount[]): EvaluatedBill {
    const inputs: DiscountInput[] = [];
    const keys = new Map<string, VisitEditorDiscount>();
    const currency = deps.vm().currency;
    discounts.forEach((discount, index) => {
      const value = couponValueInBill(discount, currency);
      if (value === null) return;
      const key = discountKey(discount);
      keys.set(key, discount);
      inputs.push({
        id: AppliedDiscountId.of(key),
        label: discount.label,
        grantedAtUtcMs: instantAt(index),
        minSpendCents: null,
        ...value,
      });
    });
    const figures = BillingSystem.draftBill(
      subtotalMoney(),
      inputs,
      deps.draft().vouchers.map((voucher) => voucher.availableCents),
    );
    return {
      figures,
      lines: figures.lines.map((line) => ({
        key: line.id,
        discount: keys.get(line.id) as VisitEditorDiscount,
        amount: line.amountCents,
      })),
    };
  }

  const bill = computed(() => evaluate(deps.draft().discounts));

  function offerBlocked(exclusive: boolean, applied: boolean): boolean {
    if (applied) return false;
    return !Combinability.canAdd(
      deps
        .draft()
        .discounts.map((discount) => combinabilityOf(discount.exclusive)),
      combinabilityOf(exclusive),
    );
  }

  const promoChoices = computed<readonly OfferChoice[]>(() => {
    const onBill = new Set(
      deps
        .draft()
        .discounts.map((discount) => discount.code)
        .filter((code): code is VoucherCode => code !== null),
    );
    return DiscountSystem.offerablePromos(
      deps.uiPromos(),
      deps.uiGrants().map((grant) => grant.couponId),
      (promo) => promo.couponId,
    ).map((promo) => {
      const applied = onBill.has(promo.code);
      return promoOfferVm(
        promo,
        applied,
        offerBlocked(promo.exclusive, applied),
        deps.wording(),
      );
    });
  });

  const grantChoices = computed<readonly OfferChoice[]>(() => {
    const onBill = new Set(
      deps
        .draft()
        .discounts.filter(
          (discount) => discount.discountSource === DiscountSource.Grant,
        )
        .map((discount) => discount.grantId),
    );
    return deps.uiGrants().map((grant) => {
      const applied = onBill.has(grant.grantId);
      return grantOfferVm(
        grant,
        applied,
        offerBlocked(grant.exclusive, applied),
        deps.wording(),
      );
    });
  });

  const discountKinds = computed(() =>
    discountKindOptions(deps.words(), {
      hasPromos: promoChoices().length > 0,
      mayDiscount: deps.uiMayDiscount(),
    }),
  );

  const discountKind = computed<DiscountKind>(() => {
    const picked = discountKindPicked();
    const offered = discountKinds()
      .map((kind) => kind.id)
      .filter((id): id is DiscountKind => Tag.has(DiscountKind, id));
    if (picked !== null && offered.includes(picked)) return picked;
    if (grantChoices().length > 0) return DiscountKind.Coupon;
    return offered[0] ?? DiscountKind.Coupon;
  });

  const discountKindLabel = computed(() =>
    discountKindLabelOf(discountKinds(), discountKind()),
  );
  const discountKindNameVm = computed(() =>
    discountKindName(discountKindLabel(), deps.words()),
  );

  const figureRead = computed<
    CouponValue.PercentOff | CouponValue.FixedAmount | null
  >(() => {
    const raw = figureDraft().trim();
    if (raw.length === 0) return null;
    switch (discountKind()) {
      case DiscountKind.Percent: {
        const digits = raw.replace(/[^\d]/g, '');
        if (digits.length === 0) return null;
        const value = CouponValue.manualPercentOff(Number(digits));
        return value.ok ? value.value : null;
      }
      case DiscountKind.Amount: {
        const minor = parsePriceInput(raw);
        const cents = minor === null ? null : PriceCents.of(minor);
        if (cents === null || !cents.ok) return null;
        const value = CouponValue.fixedAmount(cents.value, deps.vm().currency);
        return value.ok ? value.value : null;
      }
      default:
        return null;
    }
  });

  const draftedManual = computed<VisitEditorDiscount | null>(() => {
    if (deps.page()?.editorPage !== EditorPage.Discount) return null;
    const read = figureRead();
    return read === null ? null : manualDiscountOf(read);
  });

  const dockBill = computed(() => {
    const drafted = draftedManual();
    if (drafted === null) return bill();
    const currency = deps.vm().currency;
    const readable = deps
      .draft()
      .discounts.filter((entry) => couponValueInBill(entry, currency) !== null);
    return evaluate(
      DiscountSystem.withAdded(readable, drafted, (entry) =>
        promiseOf(entry, currency),
      ),
    );
  });

  const discountLines = computed(() =>
    bill().lines.map((line) => discountLineVm(line, deps.wording())),
  );
  const voucherLines = computed(() => {
    const { covers, left: holds } = bill().figures;
    return deps
      .draft()
      .vouchers.map((voucher, index) =>
        voucherLineVm(
          voucher,
          covers.at(index) ?? PriceCents.ZERO,
          holds.at(index) ?? PriceCents.ZERO,
          deps.wording(),
        ),
      );
  });

  function discountSummary(many: (count: number) => string): DiscountSummaryVm {
    return discountSummaryVm(
      discountLines(),
      voucherLines(),
      bill().figures.takenCents,
      many,
      deps.wording(),
    );
  }

  const linesRowValue = computed(() =>
    discountSummary(deps.words().discountCount),
  );
  const linesRowNameVm = computed(() =>
    linesRowName(linesRowValue(), deps.words()),
  );
  const linesOpen = linkedSignal<boolean, boolean>({
    source: () => linesRowValue().applied,
    computation: (applied, previous) => applied && (previous?.value ?? false),
  });
  function toggleLines(): void {
    linesOpen.update((open) => !open);
  }

  const discountWhisperVm = computed(() =>
    discountWhisper(
      discountLines(),
      voucherLines(),
      grantChoices(),
      deps.words(),
    ),
  );
  const discountRowValue = computed(() =>
    discountSummary(deps.words().discountApplied),
  );
  const discountRowNameVm = computed(() =>
    discountRowName(discountRowValue(), discountWhisperVm(), deps.words()),
  );

  const dockDue = computed<PriceCents | null>(
    () => dockBill().figures.balanceDueCents,
  );
  const dockWasCents = computed<PriceCents | null>(() => {
    const subtotal = subtotalMoney()?.amountCents ?? null;
    const due = dockDue();
    return subtotal === null || due === null || due >= subtotal
      ? null
      : subtotal;
  });
  const dockBillWords = computed(() =>
    dockBillVm({
      isNew: deps.isNew(),
      catalogueTotal: deps.catalogueTotal(),
      savedLabel: deps.vm().priceLabel,
      due: dockDue(),
      was: dockWasCents(),
      tip: tipCents(),
      wording: deps.wording(),
    }),
  );

  const discountApply = computed<DiscountApplyVm | null>(() =>
    deps.page()?.editorPage === EditorPage.Discount
      ? discountApplyVm({
          discountKind: discountKind(),
          code: VoucherCode.normalize(codeDraft()),
          checking: codeState() === DiscountCodeState.Checking,
          figure: figureRead(),
          wording: deps.wording(),
        })
      : null,
  );

  const manualFigure = computed(() => {
    const manual = deps
      .draft()
      .discounts.find(
        (discount) => discount.discountSource === DiscountSource.Manual,
      );
    if (manual === undefined) return '';
    const kind = discountKind();
    if (
      kind === DiscountKind.Percent &&
      manual.discountMethod === DiscountMethod.PercentOff
    ) {
      return String(manual.discountPercent);
    }
    if (
      kind === DiscountKind.Amount &&
      manual.discountMethod === DiscountMethod.FixedAmount
    ) {
      return figureOf(manual.discountAmountCents);
    }
    return '';
  });

  const figureField = computed(() => figureDraft() || manualFigure());

  const percentValue = computed<number | null>(() => {
    const digits = figureField().replace(/[^\d]/g, '');
    return digits.length === 0 ? null : Number(digits);
  });
  const percentSliderValue = computed(() => Math.min(100, percentValue() ?? 0));
  const percentValueTextVm = computed(() =>
    percentValueText(percentSliderValue(), dockBillWords().figure),
  );

  const amountCap = computed<PriceCents | null>(
    () => subtotalMoney()?.amountCents ?? null,
  );
  const amountValue = computed<PriceCents | null>(() => {
    const raw = figureField().trim();
    const minor = raw.length === 0 ? null : parsePriceInput(raw);
    if (minor === null) return null;
    const cents = PriceCents.of(minor);
    return cents.ok ? cents.value : null;
  });
  const amountSliderMax = computed<PriceCents | null>(() => {
    const subtotal = subtotalMoney()?.amountCents ?? null;
    if (subtotal === null) return null;
    const max = PriceCents.of(
      Math.floor(subtotal / AMOUNT_SLIDER_STEP_MINOR) *
        AMOUNT_SLIDER_STEP_MINOR,
    );
    return max.ok && max.value > 0 ? max.value : null;
  });
  const amountSliderValue = computed<PriceCents>(() => {
    const max = amountSliderMax() ?? PriceCents.ZERO;
    const value = amountValue() ?? PriceCents.ZERO;
    return value < max ? value : max;
  });
  const amountMarksVm = computed(() =>
    amountMarks(amountSliderMax(), deps.wording()),
  );
  const amountValueTextVm = computed(() =>
    amountValueText(
      amountSliderValue(),
      dockBillWords().figure,
      deps.wording(),
    ),
  );

  const discountCodeFigure = computed(() => codeDraft());

  function resetDiscountEntry(): void {
    settleCode();
    codeDraft.set('');
    figureDraft.set('');
    discountKindPicked.set(null);
    linesOpen.set(false);
  }

  function pickDiscountKind(id: string): void {
    discountKindPicked.set(Tag.has(DiscountKind, id) ? id : null);
    settleCode();
    codeDraft.set('');
    figureDraft.set('');
  }

  function openDiscountPage(): void {
    resetDiscountEntry();
    deps.push(EditorPage.Discount, null, 'staff-visit-discount-row');
  }

  function returnToDiscountPage(focus: string): void {
    const scan = deps.page();
    const origin = scan?.editorPage === EditorPage.Scan ? scan.subjectId : null;
    deps.replace(
      EditorPage.Discount,
      null,
      origin ?? 'staff-visit-discount-row',
    );
    deps.focusLater(focus);
  }

  function openScanner(): void {
    const discount = deps.page();
    deps.replace(
      EditorPage.Scan,
      discount?.originTestId ?? null,
      'staff-visit-discount-scan',
    );
    deps.openAtTop();
  }

  function addDiscount(discount: VisitEditorDiscount): void {
    settleCode();
    deps.draft.update((draft) => {
      const discounts = DiscountSystem.withAdded(
        draft.discounts,
        discount,
        (entry) => promiseOf(entry, deps.vm().currency),
      );
      return discounts === draft.discounts ? draft : { ...draft, discounts };
    });
  }

  function addVoucher(voucher: VisitEditorVoucher): void {
    settleCode();
    deps.draft.update((draft) => {
      const vouchers = VoucherSystem.withAddedVoucher(draft.vouchers, voucher);
      return vouchers === draft.vouchers ? draft : { ...draft, vouchers };
    });
  }

  function removeDiscount(key: string): void {
    deps.draft.update((draft) => ({
      ...draft,
      discounts: draft.discounts.filter(
        (discount) => discountKey(discount) !== key,
      ),
    }));
  }

  function removeVoucher(voucherId: GiftVoucherId): void {
    deps.draft.update((draft) => ({
      ...draft,
      vouchers: draft.vouchers.filter(
        (voucher) => voucher.voucherId !== voucherId,
      ),
    }));
  }

  function applyGrant(grantId: CouponGrantId): void {
    const grant = deps.uiGrants().find((entry) => entry.grantId === grantId);
    if (grant === undefined) return;
    addDiscount(
      grantDiscountOf(grant.grantId, grant.label, grant.value, grant.exclusive),
    );
  }

  function applyOffer(offer: OfferChoice): void {
    if (offer.applied || offer.blocked) return;
    if (offer.offerSource === OfferSource.Grant) {
      if (offer.grantId !== null) applyGrant(offer.grantId);
      return;
    }
    const promo = deps.uiPromos().find((entry) => entry.code === offer.code);
    if (promo === undefined) return;
    addDiscount(
      codeDiscountOf(promo.code, promo.label, promo.value, promo.exclusive),
    );
  }

  function commitCode(raw: string): void {
    const code = VoucherCode.normalize(raw);
    if (code.length === 0) {
      settleCode();
      return;
    }
    const draft = deps.draft();
    if (DiscountSystem.codeOnBill(code, draft.discounts, draft.vouchers)) {
      pendingCode.set(code);
      codeState.set(DiscountCodeState.Already);
      return;
    }
    pendingCode.set(code);
    codeState.set(DiscountCodeState.Checking);
    deps.emitPromoCodeEntered(code);
  }

  function scanned(code: string): void {
    returnToDiscountPage('[data-testid="staff-visit-discount-code"]');
    discountKindPicked.set(DiscountKind.Coupon);
    const normalised = VoucherCode.normalize(code);
    codeDraft.set(normalised);
    commitCode(normalised);
  }

  function typeCode(raw: string): void {
    codeDraft.set(raw);
    if (codeState() !== DiscountCodeState.Idle) settleCode();
  }

  function cappedFigure(raw: string): string {
    switch (discountKind()) {
      case DiscountKind.Percent: {
        const digits = raw.replace(/[^\d]/g, '');
        if (digits.length === 0) return raw;
        const typed: CouponValue.PercentOff = {
          discountMethod: DiscountMethod.PercentOff,
          discountPercent: Number(digits),
        };
        const capped = BillingSystem.capManual(typed, subtotalMoney());
        return capped === typed ||
          capped.discountMethod !== DiscountMethod.PercentOff
          ? raw
          : String(capped.discountPercent);
      }
      case DiscountKind.Amount: {
        const minor = parsePriceInput(raw);
        const cents = minor === null ? null : PriceCents.of(minor);
        if (cents === null || !cents.ok) return raw;
        const typed: CouponValue.FixedAmount = {
          discountMethod: DiscountMethod.FixedAmount,
          discountAmountCents: cents.value,
          discountCurrency: deps.vm().currency,
        };
        const capped = BillingSystem.capManual(typed, subtotalMoney());
        return capped === typed ||
          capped.discountMethod !== DiscountMethod.FixedAmount
          ? raw
          : figureOf(capped.discountAmountCents);
      }
      default:
        return raw;
    }
  }

  function typeFigure(raw: string): void {
    figureDraft.set(cappedFigure(raw));
  }

  function applyDiscount(): void {
    const apply = discountApply();
    if (apply === null || apply.disabled) return;
    switch (discountKind()) {
      case DiscountKind.Coupon: {
        const code = VoucherCode.normalize(codeDraft());
        codeDraft.set(code);
        commitCode(code);
        return;
      }
      case DiscountKind.Percent:
      case DiscountKind.Amount: {
        const read = figureRead();
        if (read === null) return;
        addDiscount(manualDiscountOf(read));
        figureDraft.set('');
        return;
      }
      default:
        return;
    }
  }

  function slidePercent(percent: number): void {
    figureDraft.set(String(percent));
  }

  function setPercentFromEntry(percent: number | null): void {
    if (discountKind() !== DiscountKind.Percent) return;
    const figure = percent === null ? '' : cappedFigure(String(percent));
    if (figure === figureField()) return;
    figureDraft.set(figure);
  }

  function setAmountFromEntry(minor: number | null): void {
    if (discountKind() !== DiscountKind.Amount) return;
    let figure = '';
    if (minor !== null) {
      const cents = PriceCents.of(minor);
      if (!cents.ok) return;
      figure = cappedFigure(figureOf(cents.value));
    }
    if (figure === figureField()) return;
    figureDraft.set(figure);
  }

  function slideAmount(minor: number): void {
    const cents = PriceCents.of(minor);
    if (cents.ok) figureDraft.set(figureOf(cents.value));
  }

  function adoptCodeEffectBody(): void {
    const answer = deps.uiPromoCode();
    untracked(() => {
      const pending = pendingCode();
      if (answer === null || pending === null) return;
      if (VoucherCode.normalize(answer.code) !== pending) return;
      if (answer.promo !== null) {
        addDiscount(
          codeDiscountOf(
            VoucherCode.of(pending),
            answer.promo.label,
            answer.promo.value,
            answer.promo.exclusive,
          ),
        );
        codeDraft.set('');
        return;
      }
      if (answer.voucher !== null) {
        if (answer.refusal !== null) {
          codeState.set(answer.refusal);
          return;
        }
        const due = bill().figures.balanceDueCents ?? 0;
        if (due <= 0) {
          codeState.set(DiscountCodeState.NothingLeft);
          return;
        }
        addVoucher(answer.voucher);
        codeDraft.set('');
        return;
      }
      codeState.set(DiscountCodeState.Unknown);
    });
  }

  return {
    tipRowShown,
    moneyShown,
    tipPresets,
    tipOpen,
    tipCents,
    tipTileId,
    tipTiles,
    tipTileColumns: TIP_TILE_COLUMNS,
    tipCustomShown,
    tipReadout,
    toggleTip,
    foldTip,
    pickTip,
    setTip,
    tipRowName: tipRowNameVm,
    tipCustomCents,
    setTipFromEntry,
    shopOpen,
    shopMapMounted,
    multiShop,
    shop,
    shopReadout,
    shopRowName: shopRowNameVm,
    shopView,
    shopViews: shopViewsVm,
    setShopView,
    shopPins,
    toggleShop,
    pickShop,
    discountRowShown,
    discountKindMenu,
    scanAvailable,
    discountKinds,
    discountKind,
    discountKindLabel,
    discountKindName: discountKindNameVm,
    pickDiscountKind,
    openDiscountPage,
    resetDiscountEntry,
    returnToDiscountPage,
    promoChoices,
    applyOffer,
    openScanner,
    scanned,
    discountCodeFigure,
    typeCode,
    typeFigure,
    discountApply,
    applyDiscount,
    manualFigure,
    figureField,
    percentValue,
    percentSliderValue,
    percentMarks: PERCENT_MARKS,
    percentValueText: percentValueTextVm,
    slidePercent,
    setPercentFromEntry,
    setAmountFromEntry,
    amountCap,
    amountValue,
    amountSliderMax,
    amountSliderStep: AMOUNT_SLIDER_STEP_MINOR,
    amountSliderTick: AMOUNT_SLIDER_TICK_MINOR,
    amountSliderMajor: AMOUNT_SLIDER_MAJOR_MINOR,
    amountSliderValue,
    amountMarks: amountMarksVm,
    amountValueText: amountValueTextVm,
    slideAmount,
    codeState,
    codeNote,
    codeRefused,
    discountLines,
    linesOpen,
    toggleLines,
    voucherLines,
    grantChoices,
    discountWhisper: discountWhisperVm,
    discountRowValue,
    linesRowValue,
    linesRowName: linesRowNameVm,
    discountRowName: discountRowNameVm,
    dockBillWords,
    applyGrant,
    removeDiscount,
    removeVoucher,
    commitCode,
    adoptCodeEffectBody,
    resetTipAndShop: () => {
      tipOpen.set(false);
      tipOtherOpen.set(false);
      shopOpen.set(false);
    },
  };
}
