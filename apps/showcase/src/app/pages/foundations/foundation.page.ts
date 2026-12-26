import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { UiSearchField } from '@creativo/ui/navigation-and-search';
import { UI_ICON_NAMES, UiIcon, isUiIconName } from '@creativo/ui/foundations';
import { UiStack } from '@creativo/ui/layout-and-organization';
import { placeOf } from '@creativo/showcase/catalog/navigation';
import { ScInline } from '@creativo/showcase/shared/inline';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScSection } from '@creativo/showcase/shared/section';
import { ScTokenTable } from '@creativo/showcase/shared/token-table';
import { FOUNDATIONS } from './foundations';

/** Every icon name, in the vocabulary's order, as names the icon takes. */
const NAMES = [...UI_ICON_NAMES].filter(isUiIconName);

/**
 * One Foundations page: its rules, then the token families it specifies
 * as tables drawn from the stylesheets. The page is data (`foundations.ts`)
 * and its route says which one it is; the Icons page adds the whole icon
 * vocabulary, to look a name up by.
 */
@Component({
  selector: 'cr-foundation-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScInline,
    ScPage,
    ScSection,
    ScTokenTable,
    UiIcon,
    UiSearchField,
    UiStack,
  ],
  templateUrl: './foundation.page.html',
  styleUrl: './foundation.page.css',
})
export class FoundationPage {
  private readonly route = inject(ActivatedRoute);
  private readonly id =
    this.route.snapshot.url[this.route.snapshot.url.length - 1]?.path ?? '';

  protected readonly foundation =
    FOUNDATIONS.find((candidate) => candidate.id === this.id) ?? null;
  protected readonly entry = placeOf(`/foundations/${this.id}`)?.entry ?? null;

  /** The icon vocabulary, narrowed by what is typed. */
  protected readonly query = signal('');
  protected readonly icons = computed(() => {
    const words = this.query().trim().toLowerCase();
    return NAMES.filter(
      (name) => words === '' || name.toLowerCase().includes(words),
    );
  });
  protected readonly iconCount = NAMES.length;
}
