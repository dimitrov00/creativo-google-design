import type {
  DraftPersonKey,
  SeatId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';

/** What a run reads off a seat: which it is, whose, and what it sells. */
type SeatFacts = {
  readonly seatId: SeatId;
  readonly serviceId: ServiceId;
  readonly clientId: DraftPersonKey;
};

/** What a run reads off a catalogue option: what it sells, and what goes beside it. */
type OptionFacts = {
  readonly id: string;
  readonly serviceId: ServiceId;
  readonly addOnIds?: readonly ServiceId[];
};

/** One of a person's seats, and the add-ons the page offers beside it. */
export interface AddOnRun<S extends SeatFacts, O extends OptionFacts> {
  /** The seat the add-ons are seated after — the main service. */
  readonly anchor: S;
  /** The anchor's own catalogue option — what the run is named by. */
  readonly main: O;
  /** The add-ons' options, in catalogue order. */
  readonly options: readonly O[];
}

/**
 * THE ADD-ONS ON THE SERVICE PAGE: for each of the person's seats, in
 * ladder order, the options of the add-ons its service offers (the option's
 * `addOnIds`, `AddOnSystem.offeredWith`'s answer). An add-on is offered
 * once, beside the FIRST of the person's seats that offers it — the seat it
 * will be placed after — so a fade and a beard that both take a face
 * massage show it once. A seat whose service offers none has no run.
 */
export function addOnRunsOf<S extends SeatFacts, O extends OptionFacts>(
  legs: readonly S[],
  personId: string,
  options: readonly O[],
): readonly AddOnRun<S, O>[] {
  const runs: AddOnRun<S, O>[] = [];
  const offered = new Set<string>();
  for (const leg of legs) {
    if (leg.clientId !== personId) continue;
    const main = options.find((option) => option.serviceId === leg.serviceId);
    const addOnIds = main?.addOnIds ?? [];
    if (main === undefined || addOnIds.length === 0) continue;
    const run: O[] = [];
    for (const option of options) {
      if (!addOnIds.includes(option.serviceId) || offered.has(option.id)) {
        continue;
      }
      offered.add(option.id);
      run.push(option);
    }
    if (run.length > 0) runs.push({ anchor: leg, main, options: run });
  }
  return runs;
}

/**
 * The legs with `leg` seated RIGHT AFTER its main seat `anchor` — after the
 * add-ons already following it for the same person (`addOnIds`), so a
 * second add-on lines up behind the first. Legs run serially from the
 * visit's start in ladder order, so this is where it starts. Without the
 * anchor on the ladder, it goes last.
 */
export function withAddOnAfter<L extends SeatFacts>(
  legs: readonly L[],
  anchor: SeatId,
  addOnIds: readonly ServiceId[],
  leg: L,
): readonly L[] {
  const placed: L[] = [];
  // The anchor's person while its run of add-ons lasts; `null` outside it.
  let owner: DraftPersonKey | null = null;
  let seated = false;
  for (const entry of legs) {
    if (
      owner !== null &&
      (entry.clientId !== owner || !addOnIds.includes(entry.serviceId))
    ) {
      placed.push(leg);
      owner = null;
      seated = true;
    }
    placed.push(entry);
    if (!seated && entry.seatId === anchor) owner = entry.clientId;
  }
  if (!seated) placed.push(leg);
  return placed;
}
