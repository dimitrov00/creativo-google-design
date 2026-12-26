import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { pathOfElement } from '@creativo/showcase/catalog/navigation';
import { ElementDocs } from '@creativo/showcase/catalog/element-docs.service';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScSection } from '@creativo/showcase/shared/section';

/** How many elements a row names before it says how many more there are. */
const SHOWN = 6;

interface Row {
  readonly date: string;
  readonly subject: string;
  readonly links: readonly { readonly name: string; readonly path: string }[];
  readonly more: number;
}

interface Month {
  readonly title: string;
  readonly rows: readonly Row[];
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** «2026-11-26» reads «November 2026»: the months are words, never a clock. */
function monthOf(date: string): string {
  const [year, month] = date.split('-');
  return `${MONTHS[Number(month) - 1] ?? month} ${year}`;
}

/**
 * What changed in the design system, newest first: the history of
 * `libs/ui`, one row per change, with the elements each one touched. Read
 * from git by `pnpm ui:index`, so nobody keeps it.
 */
@Component({
  selector: 'cr-whats-new-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ScPage, ScSection],
  templateUrl: './whats-new.page.html',
  styleUrl: './whats-new.page.css',
})
export class WhatsNewPage {
  private readonly docs = inject(ElementDocs);

  protected readonly months = computed<readonly Month[]>(() => {
    const months: { title: string; rows: Row[] }[] = [];
    for (const entry of this.docs.timeline()) {
      const title = monthOf(entry.date);
      let month = months.at(-1);
      if (month === undefined || month.title !== title) {
        month = { title, rows: [] };
        months.push(month);
      }
      month.rows.push({
        date: entry.date,
        subject: entry.subject,
        links: entry.elements.slice(0, SHOWN).map((element) => ({
          name: element.name,
          path: pathOfElement(element.name),
        })),
        more: Math.max(0, entry.elements.length - SHOWN),
      });
    }
    return months;
  });
}
