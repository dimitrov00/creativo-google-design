import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import type { UiContext } from '@creativo/ui/environment';
import {
  SC_CONTEXT_READINGS,
  type ScContextProbe,
  type ScContextReadings,
} from './context-probe';

/**
 * Each context's name as a column heads it. Total over `UiContext`, so a
 * context the environment gains does not compile until the page names it.
 */
const CONTEXT_NAMES = {
  content: 'Content',
  topBar: 'Top bar',
  bottomBar: 'Bottom bar',
  floatingBar: 'Floating bar',
  sectionHeader: 'Section header',
  card: 'Card',
  list: 'List',
  listRow: 'List row',
  form: 'Form',
  notice: 'Notice',
  menu: 'Menu',
  alert: 'Alert',
  tabBar: 'Tab bar',
} as const satisfies Record<UiContext, string>;

/**
 * How a cell's stage places what it holds: `center` in the middle, `fill`
 * across the stage's width, a bar on its `top` or `bottom` edge, `pane` a
 * positioned box an anchored bar pins to, and `scroll` a box that scrolls,
 * as a sheet's body does.
 */
export type ScContextStage =
  'center' | 'fill' | 'top' | 'bottom' | 'pane' | 'scroll';

/**
 * One cell of the Contexts page: a real container on a stage, headed by the
 * context it stands for and the container that gives it, and under it what
 * each `scContextProbe` inside reads at run time: the context from DI and
 * the look its element stamps. A probe registers with the cell it is made
 * under (`SC_CONTEXT_READINGS`), so one in a sample's own template counts
 * as one written in the cell. A cell with a context is a column of the
 * matrix (`data-context`); one without is a composition of its own.
 */
@Component({
  selector: 'sc-context-cell',
  template: `
    <figure class="sc-context-cell" [attr.data-context]="scContext()">
      <figcaption class="sc-context-cell__head" data-sc-prose>
        <span class="sc-context-cell__name">{{ name() }}</span>
        @if (scContainer(); as container) {
          <code class="sc-context-cell__container">{{ container }}</code>
        }
      </figcaption>
      <div
        class="sc-context-cell__stage"
        data-sc-sample
        [attr.data-stage]="scStage()"
      >
        <ng-content />
      </div>
      <div class="sc-context-cell__readings" data-sc-prose>
        @for (probe of probes(); track probe) {
          <p
            class="sc-context-cell__reading"
            [attr.data-probe]="probe.scContextProbe()"
            [attr.data-reads]="probe.context()"
          >
            @if (probe.scContextProbe(); as label) {
              <span class="sc-context-cell__label">{{ label }}</span>
            }
            <code
              ><b>{{ probe.context() }}</b
              >{{ tailOf(probe.stamps()) }}</code
            >
          </p>
          @if (probe.knobs().length > 0) {
            <p class="sc-context-cell__reading sc-context-cell__knobs">
              <span class="sc-context-cell__label">knobs</span>
              <code>{{ probe.knobs().join(' · ') }}</code>
            </p>
          }
        }
        <ng-content select="[scNote]" />
      </div>
    </figure>
  `,
  styles: `
    /* In a grid, a cell takes three of its rows (head, stage, readings) as
       a subgrid, so the stages of a row of cells line up and share one
       height. Anywhere else it is a grid of its own. */
    :host {
      display: grid;
      grid-row: span 3;
      grid-template-rows: subgrid;
      row-gap: var(--sys-space-compact);
      min-inline-size: 0;
    }
    .sc-context-cell {
      display: grid;
      grid-row: span 3;
      grid-template-rows: subgrid;
      row-gap: var(--sys-space-compact);
      margin: 0;
    }
    .sc-context-cell__head,
    .sc-context-cell__readings {
      display: grid;
      gap: 0.125rem;
      min-inline-size: 0;
    }
    .sc-context-cell__name {
      font: var(--sys-font-footnote);
      font-weight: 600;
      color: var(--sys-color-foreground);
    }
    .sc-context-cell__container,
    .sc-context-cell__reading {
      font: var(--sys-font-caption);
      font-family: var(--sys-font-family-mono);
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-secondary-label);
      overflow-wrap: anywhere;
    }
    .sc-context-cell__reading {
      margin: 0;
    }
    .sc-context-cell__reading b {
      font-weight: 700;
      color: var(--sys-color-foreground);
    }
    .sc-context-cell__label::after {
      content: ': ';
    }
    /* The stage: a piece of screen, the page's own background inside a
       hairline, so a bar reads as a bar and a card as a card on it. */
    .sc-context-cell__stage {
      display: flex;
      flex-direction: column;
      min-block-size: 9rem;
      min-inline-size: 0;
      border: 1px solid var(--sys-color-separator);
      border-radius: var(--control-radius-prominent);
      corner-shape: var(--sys-corner-shape);
      background: var(--sys-color-background);
      overflow: clip;
    }
    .sc-context-cell__stage[data-stage='center'] {
      align-items: center;
      justify-content: center;
      padding: var(--sys-space-regular);
    }
    .sc-context-cell__stage[data-stage='fill'] {
      justify-content: center;
      padding: var(--sys-space-regular);
    }
    .sc-context-cell__stage[data-stage='bottom'] {
      justify-content: flex-end;
    }
    /* A positioned box: a bar anchored to the pane pins to its floor. */
    .sc-context-cell__stage[data-stage='pane'] {
      position: relative;
    }
    /* A box that scrolls on a sheet's surface, as a sheet's body does: a
       sheet header in it keeps its sheet form instead of taking the
       page's. */
    .sc-context-cell__stage[data-stage='scroll'] {
      overflow-y: auto;
      background: var(--sys-color-surface);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: SC_CONTEXT_READINGS, useExisting: ScContextCell }],
})
export class ScContextCell implements ScContextReadings {
  /** The context this cell is the column of; none for a composition. */
  readonly scContext = input<UiContext | null>(null);
  /** The heading, when it is not the context's own name. */
  readonly scName = input<string | null>(null);
  /** The container that gives the context, as markup names it. */
  readonly scContainer = input<string | null>(null);
  readonly scStage = input<ScContextStage>('center');

  /** The probes made under the cell, in the order they were made. */
  protected readonly probes = signal<readonly ScContextProbe[]>([]);

  register(probe: ScContextProbe): void {
    this.probes.update((probes) => [...probes, probe]);
  }

  unregister(probe: ScContextProbe): void {
    this.probes.update((probes) => probes.filter((each) => each !== probe));
  }

  protected readonly name = computed(() => {
    const context = this.scContext();
    return this.scName() ?? (context === null ? '' : CONTEXT_NAMES[context]);
  });

  /** The stamps after the context: « · borderedProminent · regular». */
  protected tailOf(stamps: readonly string[]): string {
    return stamps.map((stamp) => ` · ${stamp}`).join('');
  }
}
