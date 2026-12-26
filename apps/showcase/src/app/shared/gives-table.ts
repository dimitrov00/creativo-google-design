import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  type UiEnvironment,
  type UiEnvironmentModifier,
  injectUiEnvironment,
  provideUiEnvironmentModifier,
} from '@creativo/ui/foundations';
import {
  SC_ELEMENT_CONTEXTS,
  type ScElementContexts,
} from '@creativo/showcase/catalog/context-looks';
import { ScReferenceTable, type ScReferenceRow } from './reference-table';

/**
 * The styles set around the container, each at a value no container gives:
 * what still reaches the probe inside passes through, what is gone the
 * container reset, and a value that differs the container set itself.
 */
const AROUND = {
  buttonStyle: 'bordered',
  controlSize: 'large',
  labelStyle: 'titleOnly',
  tint: 'accent',
  badgeProminence: 'decreased',
  headerProminence: 'increased',
} as const satisfies Partial<UiEnvironment>;

type AroundKey = keyof typeof AROUND;
const AROUND_KEYS = Object.keys(AROUND) as AroundKey[];

/** A value as the tables print it: `null` is the look no value names. */
const printed = (value: unknown): string =>
  value === null || value === undefined ? 'none' : String(value);

/** One element's look in `context`, as a row of the table. */
function rowOf(
  element: ScElementContexts,
  context: UiEnvironment['context'],
): ScReferenceRow {
  const instead = element.instead?.[context] ?? null;
  if (instead !== null) {
    return {
      name: element.name,
      badge: 'not drawn',
      cells: [{ text: `Write ${instead} instead.` }, {}],
    };
  }
  const look = element.looks?.[context] as
    Readonly<Record<string, unknown>> | undefined;
  if (look === undefined) {
    return { name: element.name, cells: [{ code: 'drawn' }, {}] };
  }
  // A flag is said by its name when it holds (`fill`), and not at all when
  // it does not: a bare `false` says nothing to a reader.
  const own = Object.entries(look)
    .filter(([key]) => key !== 'controlSize' && !key.startsWith('corner'))
    .filter(([, value]) => value !== false)
    .map(([key, value]) =>
      value === true
        ? key
        : key.startsWith('primaryAction')
          ? `primary ${printed(value)}`
          : printed(value),
    );
  const size = look['controlSize'];
  return {
    name: element.name,
    cells: [
      own.length > 0 ? { code: own.join(' · ') } : {},
      size === undefined ? {} : { code: printed(size) },
    ],
  };
}

/**
 * Inside the container a «What it gives its content» table is about: it
 * reads, from DI, the environment the container gives what it holds.
 */
@Directive({ selector: '[scGivesProbe]' })
export class ScGivesProbe {
  readonly environment = injectUiEnvironment();

  constructor() {
    inject(ScGivesTable).probe.set(this);
  }
}

/**
 * A container's «What it gives its content» (docs/designs/contextual-styling.md
 * § 7.2), read at run time: the page projects the real container with an
 * `[scGivesProbe]` inside it, and the table reads what reaches the probe —
 * the context and the backdrop, the styles set around it that the container
 * resets or sets — then prints each element's look in that context from the
 * element's own table. The container is drawn out of sight: only DI is read.
 *
 *   <sc-gives-table scLabel="Toolbar gives">
 *     <ui-toolbar><span scGivesProbe></span></ui-toolbar>
 *   </sc-gives-table>
 */
@Component({
  selector: 'sc-gives-table',
  imports: [ScReferenceTable],
  providers: [provideUiEnvironmentModifier(ScGivesTable)],
  template: `
    <div class="sc-gives-table__stage" hidden><ng-content /></div>
    @if (says(); as said) {
      <sc-reference-table
        [scColumns]="['It gives', 'Value']"
        [scRows]="said"
        [scLabel]="scLabel() + ': what it says'"
      />
      <sc-reference-table
        [scColumns]="['Element', 'Look there', 'Size']"
        [scRows]="elements()"
        [scLabel]="scLabel() + ': what its content takes'"
      />
    }
  `,
  styles: `
    /* One column no wider than the page: a grid's auto column takes its
       widest table's min-content (595px at 390, the list-row page scrolled
       sideways), so the track is told it may shrink and each table fits or
       scrolls inside its own box. */
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--sys-space-regular);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScGivesTable implements UiEnvironmentModifier {
  /** The tables' accessible name: «Toolbar gives». */
  readonly scLabel = input.required<string>();

  /** The styles set around the container, for the probe to read. */
  readonly environmentValues = signal<Partial<UiEnvironment>>(AROUND);

  /** The probe inside the container, once made. */
  readonly probe = signal<ScGivesProbe | null>(null);

  private readonly given = computed(() => this.probe()?.environment() ?? null);

  /** What the container says: its context, its backdrop, what it resets and
   *  what it sets of the styles set around it. */
  protected readonly says = computed<readonly ScReferenceRow[] | null>(() => {
    const given = this.given();
    if (given === null) return null;
    const reset = AROUND_KEYS.filter((key) => given[key] === undefined);
    const set = AROUND_KEYS.filter(
      (key) => given[key] !== undefined && given[key] !== AROUND[key],
    );
    return [
      { name: 'Context', cells: [{ code: given.context }] },
      { name: 'Backdrop', cells: [{ code: given.backdrop }] },
      {
        name: 'Resets',
        cells: [reset.length > 0 ? { code: reset.join(' · ') } : {}],
      },
      {
        name: 'Sets',
        cells: [
          set.length > 0
            ? { code: set.map((key) => `${key} ${given[key]}`).join(' · ') }
            : {},
        ],
      },
    ];
  });

  /** Each element's look where the container's content stands. */
  protected readonly elements = computed<readonly ScReferenceRow[]>(() => {
    const given = this.given();
    if (given === null) return [];
    return SC_ELEMENT_CONTEXTS.map((element) => rowOf(element, given.context));
  });
}
