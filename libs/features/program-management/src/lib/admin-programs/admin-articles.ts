import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  ArticleAction,
  ArticleCopy,
  ArticleState,
} from '@creativo/domains/marketing/components';
import type { Article } from '@creativo/domains/marketing/entities';
import { writeArticle } from '@creativo/domains/marketing/pipelines';
import { ArticleSystem } from '@creativo/domains/marketing/systems';
import { ArticleId, Locale } from '@creativo/domains/foundation/primitives';
import { localeFor } from '@creativo/infrastructure/i18n';
import {
  ARTICLE_PORTS,
  CLOCK_PORTS,
  ID_PORTS,
} from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiAlert, UiNotice } from '@creativo/ui/presentation';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiTextField } from '@creativo/ui/selection-and-input';
import {
  UiCard,
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';

@Component({
  selector: 'lib-admin-articles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-articles.html',
  styleUrl: './admin-articles.css',
  imports: [
    UiAlert,
    UiNotice,
    TranslocoDirective,
    UiTextDirective,
    UiForegroundStyleDirective,
    UiTextField,
    UiStack,
    UiButton,
    UiCard,
    UiListGroup,
    UiListRow,
    UiDisclosureGroup,
  ],
})
export class AdminArticles {
  private readonly articles = inject(ARTICLE_PORTS);
  private readonly save = writeArticle({
    ...this.articles,
    ...inject(CLOCK_PORTS),
  });
  private readonly ids = inject(ID_PORTS);
  private readonly injector = inject(Injector);
  private readonly i18n = inject(TranslocoService);
  private readonly lang = toSignal(this.i18n.langChanges$, {
    initialValue: this.i18n.getActiveLang(),
  });
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly request = signal<{ count: number }>({
    count: ArticleSystem.page,
  });
  protected readonly load = toSignal(
    toObservable(this.request).pipe(
      switchMap(({ count }) => this.articles.observeArticles(false, count + 1)),
    ),
  );
  protected readonly page = computed(() => {
    const load = this.load();
    return load?.ok
      ? ArticleSystem.pageOf(load.value, this.request().count)
      : null;
  });

  protected readonly languages = [Locale.Bg, Locale.En];
  protected readonly article = signal<Article | null>(null);
  protected readonly copy = signal<ArticleCopy>(ArticleCopy.blank());
  protected readonly editing = signal(false);
  protected readonly reviewing = signal(false);
  protected readonly discarding = signal(false);
  protected readonly pending = signal(false);
  protected readonly failed = signal(false);
  protected readonly saved = signal<ArticleAction | null>(null);
  protected readonly titleLimit = ArticleCopy.titleLimit;
  protected readonly bodyLimit = ArticleCopy.bodyLimit;
  protected readonly action = ArticleAction;
  protected readonly published = ArticleState.Published;
  protected readonly language = ArticleSystem.language;
  protected readonly stale = computed(() => {
    const article = this.article();
    const page = this.page();
    return !!article && !!page && ArticleSystem.stale(article, page.rows);
  });
  protected readonly live = computed(
    () => this.article()?.articleState === ArticleState.Published,
  );
  protected readonly valid = computed(() => ArticleCopy.valid(this.copy()));
  protected readonly complete = computed(() =>
    ArticleCopy.complete(this.copy()),
  );
  protected readonly changed = computed(
    () => !ArticleCopy.same(this.copy(), this.article() ?? ArticleCopy.blank()),
  );
  private id: ArticleId | null = null;

  protected label(article: Article): string {
    return (
      ArticleSystem.language(article, localeFor(this.lang())).title ||
      article.titleBg ||
      article.titleEn
    );
  }

  protected refresh(more = false): void {
    this.request.update(({ count }) => ({
      count: more ? count + ArticleSystem.page : count,
    }));
  }

  protected open(article: Article | null): void {
    if (this.pending()) return;
    this.id = article?.id ?? ArticleId.of(this.ids.nextId());
    this.article.set(article);
    this.copy.set(article ?? ArticleCopy.blank());
    this.editing.set(true);
    this.reviewing.set(false);
    this.failed.set(false);
    this.saved.set(null);
    this.focus();
  }

  protected answerDiscard(answer: string): void {
    this.discarding.set(false);
    if (answer === 'discard') this.back();
  }

  protected back(): void {
    if (this.pending()) return;
    this.editing.set(false);
    this.reviewing.set(false);
    this.failed.set(false);
    this.saved.set(null);
    this.focus();
  }

  protected change(locale: Locale, title: boolean, event: Event): void {
    const source = event.target;
    if (!(
      source instanceof HTMLInputElement ||
      source instanceof HTMLTextAreaElement
    ))
      return;
    const value = source.value;
    const key =
      locale === Locale.Bg
        ? title
          ? 'titleBg'
          : 'bodyBg'
        : title
          ? 'titleEn'
          : 'bodyEn';
    this.copy.update((copy) => ({ ...copy, [key]: value }));
    this.failed.set(false);
    this.saved.set(null);
    this.reviewing.set(false);
  }

  protected preview(show: boolean): void {
    this.reviewing.set(show);
    this.saved.set(null);
    this.focus();
  }

  private focus(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected async commit(articleAction: ArticleAction): Promise<void> {
    if (
      !this.id ||
      this.pending() ||
      !this.page() ||
      this.stale() ||
      (articleAction !== ArticleAction.Save && !this.reviewing())
    )
      return;
    this.pending.set(true);
    this.failed.set(false);
    this.saved.set(null);
    try {
      const result = await this.save({
        id: this.id,
        previous: this.article(),
        copy: this.copy(),
        articleAction,
      });
      if (!result.ok) {
        this.failed.set(true);
        return;
      }
      this.article.set(result.value);
      this.copy.set(result.value);
      this.saved.set(articleAction);
      this.reviewing.set(false);
      this.focus();
    } finally {
      this.pending.set(false);
    }
  }
}
