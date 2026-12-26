import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Component,
  type EnvironmentProviders,
  Injectable,
  type Type,
  input,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type Translation,
  type TranslocoLoader,
  TranslocoService,
  provideTransloco,
} from '@jsverse/transloco';
import { type Observable, of } from 'rxjs';
import { RichBlockKind } from '@creativo/domains/foundation/components';
import { RichTextSystem } from '@creativo/domains/foundation/systems';
import {
  SiteFooterComponent,
  SiteHeaderComponent,
} from '@creativo/features/shared/shell';
import { MarketingPrivacy } from '../marketing-privacy/marketing-privacy';
import { MarketingTerms } from '../marketing-terms/marketing-terms';
import { LegalDocument } from './legal-document';
import {
  type LegalDocumentTable,
  PRIVACY_DOCUMENT,
  TERMS_DOCUMENT,
} from './legal-document.vm';

type Lang = 'bg' | 'en';
const LANGS: readonly Lang[] = ['bg', 'en'];

type SectionWords = { readonly title: string; readonly body: string };

type LegalWords = {
  readonly title: string;
  readonly lede: string;
  /** In the files' order. */
  readonly sections: ReadonlyMap<string, SectionWords>;
};

/** The app's own catalogue for `lang`, read off disk — never re-typed. */
function catalogue(lang: Lang): Translation {
  const file = resolve(
    __dirname,
    `../../../../../../infrastructure/i18n/src/assets/i18n/${lang}.json`,
  );
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the app's own catalogue.
  return JSON.parse(readFileSync(file, 'utf8')) as Translation;
}

/** One document's words in `lang`: `legal.terms` → `catalogue.legal.terms`. */
function wordsOf(table: LegalDocumentTable, lang: Lang): LegalWords {
  let node: unknown = catalogue(lang);
  for (const key of table.wordsKey.split('.')) {
    node = new Map(Object.entries(node as object)).get(key);
  }
  const words = node as Omit<LegalWords, 'sections'> & {
    readonly sections: object;
  };
  return {
    title: words.title,
    lede: words.lede,
    sections: new Map(Object.entries(words.sections)) as ReadonlyMap<
      string,
      SectionWords
    >,
  };
}

const DOCUMENTS: readonly (readonly [
  string,
  LegalDocumentTable,
  Type<unknown>,
  string,
])[] = [
  ['terms', TERMS_DOCUMENT, MarketingTerms, '/privacy'],
  ['privacy', PRIVACY_DOCUMENT, MarketingPrivacy, '/terms'],
];

@Injectable()
class CatalogueLoader implements TranslocoLoader {
  getTranslation(lang: string): Observable<Translation> {
    return of(catalogue(lang === 'en' ? 'en' : 'bg'));
  }
}

function provideCatalogue(): EnvironmentProviders[] {
  return provideTransloco({
    config: {
      availableLangs: ['bg', 'en'],
      defaultLang: 'bg',
      missingHandler: { logMissingKey: false },
    },
    loader: CatalogueLoader,
  });
}

/** The site's chrome has specs of its own; here it only holds its place. */
@Component({ selector: 'cr-site-header', template: '' })
class HeaderStandIn {
  readonly uiOverHero = input(true);
}

@Component({ selector: 'cr-site-footer', template: '' })
class FooterStandIn {}

async function render(page: Type<unknown>, lang: Lang): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [page],
    providers: [...provideCatalogue()],
  });
  TestBed.overrideComponent(LegalDocument, {
    remove: { imports: [SiteHeaderComponent, SiteFooterComponent] },
    add: { imports: [HeaderStandIn, FooterStandIn] },
  });
  TestBed.inject(TranslocoService).setActiveLang(lang);
  const fixture = TestBed.createComponent(page);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('the legal documents’ words', () => {
  describe.each(DOCUMENTS)('%s', (_name, table) => {
    it.each(LANGS)(
      'every section the page lists has a title and a body in %s, and no other section is written',
      (lang) => {
        const words = wordsOf(table, lang);
        expect(words.title.trim()).not.toBe('');
        expect(words.lede.trim()).not.toBe('');
        expect([...words.sections.keys()]).toEqual([...table.sections]);
        for (const id of table.sections) {
          expect(words.sections.get(id)?.title.trim(), id).not.toBe('');
          expect(words.sections.get(id)?.body.trim(), id).not.toBe('');
        }
      },
    );

    it.each(LANGS)(
      'every body in %s is the Markdown the page can draw: no picture, no heading of its own',
      (lang) => {
        const words = wordsOf(table, lang);
        for (const id of table.sections) {
          const blocks = RichTextSystem.parse(
            words.sections.get(id)?.body ?? '',
          );
          expect(blocks.length, id).toBeGreaterThan(0);
          expect(
            blocks.filter(
              (block) =>
                block.richBlockKind === RichBlockKind.Image ||
                block.richBlockKind === RichBlockKind.Heading,
            ),
            id,
          ).toEqual([]);
        }
      },
    );
  });
});

describe('the legal pages', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  describe.each(DOCUMENTS)('/%s', (_name, table, page, otherPath) => {
    it.each(LANGS)(
      'opens on its title, says it is a draft and draws every section in %s',
      async (lang) => {
        const words = wordsOf(table, lang);
        const host = await render(page, lang);

        expect(host.querySelector('h1')?.textContent?.trim()).toBe(words.title);
        const draft = host.querySelector('[data-testid="legal-draft"]');
        expect(draft?.getAttribute('data-tone')).toBe('warning');
        expect(draft?.getAttribute('role')).toBe('note');

        const titles = Array.from(
          host.querySelectorAll('[data-testid="legal-section"] > h2'),
          (heading) => heading.textContent?.trim(),
        );
        expect(titles).toEqual(
          table.sections.map((id) => words.sections.get(id)?.title),
        );
        // Each section is named by its own heading.
        for (const section of Array.from(
          host.querySelectorAll('[data-testid="legal-section"]'),
        )) {
          const id = section.getAttribute('aria-labelledby') ?? '';
          expect(section.querySelector(`h2#${id}`)).not.toBeNull();
        }
      },
    );

    it.each(LANGS)(
      'prints no Markdown mark and no raw key in %s, and links the other document',
      async (lang) => {
        const host = await render(page, lang);
        const main = host.querySelector('main');
        const text = main?.textContent ?? '';

        expect(text).not.toContain('**');
        expect(text).not.toContain('](');
        expect(text).not.toMatch(/\blegal\.\w/);
        expect(main?.querySelector(`a[href="${otherPath}"]`)).not.toBeNull();
      },
    );
  });
});
