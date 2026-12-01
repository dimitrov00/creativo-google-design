import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RichSpanStyle, RichText } from '@core/components';
import { RichTextSystem } from '@core/systems';
import { UiStack } from '@creativo/ui/layout';
import { UiTextDirective, UiWeightDirective } from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiListRow,
  type UiMarkedRun,
  UiMarkedText,
  type UiRichImageSource,
  UiRichText,
} from '@creativo/ui/patterns';
import { SampleLanguage } from '@showcase/catalog/sample-language.service';
import { ScAnatomy, type ScAnatomyPart } from '@showcase/shared/anatomy';
import { ScCaption } from '@showcase/shared/caption';
import { ScDemo } from '@showcase/shared/demo';
import { ScDoDont } from '@showcase/shared/do-dont';
import { ScFigure, ScFigures } from '@showcase/shared/figure';
import { ScPage } from '@showcase/shared/page';
import { ScPractice } from '@showcase/shared/practice';
import { ScSection } from '@showcase/shared/section';
import {
  ANATOMY_BODY,
  BLOCK_SAMPLES,
  type Bilingual,
  type BodySample,
  LEVELS_BODY,
  LINK_SAMPLES,
  MATCH,
  OUTSIDE_BODY,
  PICTURE_ADDRESS,
  PICTURE_BODY,
  PICTURE_ID,
  ROLE_BODY,
  RUN_SAMPLES,
} from './rich-text.samples';

/** One figure: its caption, the marks under it and the blocks it draws. */
interface DrawnSample {
  readonly id: string;
  readonly caption: string;
  readonly marks: string;
  readonly blocks: RichText;
}

@Component({
  selector: 'cr-rich-text-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScAnatomy,
    ScCaption,
    ScDemo,
    ScDoDont,
    ScFigure,
    ScFigures,
    ScPage,
    ScPractice,
    ScSection,
    UiListGroup,
    UiListRow,
    UiMarkedText,
    UiRichText,
    UiStack,
    UiTextDirective,
    UiWeightDirective,
  ],
  templateUrl: './rich-text.page.html',
  styleUrl: './rich-text.page.css',
  host: { '(click)': 'holdSitePath($event)' },
})
export class RichTextPage {
  /**
   * The samples' language. A body is parsed from Markdown, so each is said
   * here in the language the samples speak and not swapped on the page.
   */
  private readonly samples = inject(SampleLanguage);

  /** The element's pieces, found on the live element by selector. */
  protected readonly anatomyParts: readonly ScAnatomyPart[] = [
    {
      target: '.ui-rich-text__heading',
      label: 'Heading',
      note: 'Two levels, read under the host’s own title.',
      at: 0.08,
    },
    {
      target: '.ui-rich-text__list',
      label: 'List',
      note: 'Bulleted or numbered, one level. The markers are the secondary ink.',
      at: 0.72,
    },
    {
      target: '.ui-rich-text__quote',
      label: 'Quote',
      note: 'Set off by a rule on its leading edge, in the secondary ink.',
      at: 0.94,
    },
    {
      target: '.ui-rich-text__paragraph',
      label: 'Paragraph',
      note: 'The body face. A typed line break stays a line break.',
      side: 'bottom',
      at: 0.06,
    },
    {
      target: 'a[data-link]',
      label: 'Link',
      note: 'Read in the body’s ink. The underline says it is a link.',
      side: 'bottom',
    },
  ];

  protected readonly anatomy = computed(() => this.parsed(ANATOMY_BODY));

  /** Usage: a role's description as it is stored, and the blocks it parses to. */
  protected readonly stored = computed(() => this.said(ROLE_BODY));
  protected readonly role = computed(() => RichTextSystem.parse(this.stored()));

  protected readonly blocks = computed(() => this.drawn(BLOCK_SAMPLES));
  protected readonly runs = computed(() => this.drawn(RUN_SAMPLES));
  protected readonly links = computed(() => this.drawn(LINK_SAMPLES));

  protected readonly levels = computed(() => this.parsed(LEVELS_BODY));

  protected readonly picture = computed(() => this.parsed(PICTURE_BODY));
  /** The one picture this page can address; any other id has no address yet. */
  protected readonly imageSource: UiRichImageSource = (imageId) =>
    imageId === PICTURE_ID ? PICTURE_ADDRESS : null;

  /** Outside the subset: what was typed, and what the element prints. */
  protected readonly outsideStored = computed(() => this.said(OUTSIDE_BODY));
  protected readonly outside = computed(() =>
    RichTextSystem.parse(this.outsideStored()),
  );

  /** The do: a search match as the runs `ui-marked-text` prints. */
  protected readonly match = computed<readonly UiMarkedRun[]>(() => {
    const name = MATCH[this.samples.language()];
    return [
      { text: name.hit, hit: true },
      { text: name.rest, hit: false },
    ];
  });
  /** The don't: the same match faked with a bold run of a body. */
  protected readonly boldMatch = computed<RichText>(() => {
    const name = MATCH[this.samples.language()];
    return [
      RichText.paragraph([
        RichText.span(name.hit, RichSpanStyle.Bold),
        RichText.span(name.rest),
      ]),
    ];
  });

  /**
   * A site path in a sample body is the product's (`/careers`), and this
   * site has no such page: that one press is held. A web address, an
   * e-mail and a phone number act as they do in the product.
   */
  protected holdSitePath(event: Event): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const href = target.closest('a[data-link]')?.getAttribute('href') ?? '';
    if (href.startsWith('/')) event.preventDefault();
  }

  private said(body: Bilingual): string {
    return body[this.samples.language()];
  }

  private parsed(body: Bilingual): RichText {
    return RichTextSystem.parse(this.said(body));
  }

  private drawn(samples: readonly BodySample[]): readonly DrawnSample[] {
    return samples.map((sample) => ({
      id: sample.id,
      caption: sample.caption,
      marks: sample.marks,
      blocks: this.parsed(sample.body),
    }));
  }
}
