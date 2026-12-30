import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ArticleSystem } from '@creativo/domains/marketing/systems';
import { ARTICLE_PORTS } from '@creativo/infrastructure/ports';
import { localeFor } from '@creativo/infrastructure/i18n';
import { UiTextDirective } from '@creativo/ui/foundations';
import { UiNotice } from '@creativo/ui/presentation';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiDisclosureGroup,
  UiStack,
} from '@creativo/ui/layout-and-organization';

@Component({
  selector: 'cr-public-articles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './public-articles.html',
  styleUrl: './public-articles.css',
  imports: [
    TranslocoDirective,
    UiNotice,
    UiTextDirective,
    UiStack,
    UiButton,
    UiDisclosureGroup,
  ],
})
export class PublicArticles {
  private readonly articles = inject(ARTICLE_PORTS);
  private readonly i18n = inject(TranslocoService);
  private readonly lang = toSignal(this.i18n.langChanges$, {
    initialValue: this.i18n.getActiveLang(),
  });
  protected readonly locale = computed(() => localeFor(this.lang()));
  protected readonly language = ArticleSystem.language;
  private readonly request = signal<{ count: number }>({
    count: ArticleSystem.page,
  });
  protected readonly load = toSignal(
    toObservable(this.request).pipe(
      switchMap(({ count }) => this.articles.observeArticles(true, count + 1)),
    ),
  );
  protected readonly page = computed(() => {
    const load = this.load();
    return load?.ok
      ? ArticleSystem.pageOf(load.value, this.request().count)
      : null;
  });

  protected refresh(more = false): void {
    this.request.update(({ count }) => ({
      count: more ? count + ArticleSystem.page : count,
    }));
  }
}
