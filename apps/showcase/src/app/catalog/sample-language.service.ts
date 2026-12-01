import { DOCUMENT } from '@angular/common';
import {
  DestroyRef,
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import {
  type SampleLanguageCode,
  type SampleWordTable,
  SampleWords,
} from './sample-words';

const LANGUAGE_KEY = 'showcase-sample-language';

/**
 * A region whose words are a sample's; inside one, a piece that is
 * documentation (`data-sc-prose`) and a piece that must stay as written
 * because its language is the point (`data-sc-verbatim`).
 */
const SAMPLE = 'data-sc-sample';
const PROSE = 'data-sc-prose';
const VERBATIM = 'data-sc-verbatim';
const NEAREST = `[${SAMPLE}],[${PROSE}],[${VERBATIM}],sc-code,script,style`;

/** The attributes that hold words someone reads or hears. */
const WORDED = [
  'aria-label',
  'aria-valuetext',
  'placeholder',
  'title',
  'alt',
] as const;

type Kept = { original: string; written: string };

/**
 * The language the samples speak: the product's two, Bulgarian first.
 *
 * A sample is written once, as plain markup, in the language its page was
 * written in. This service says it in the other one: it watches the regions
 * marked `data-sc-sample`, and swaps their text and their worded attributes
 * for the other half of the pair (`sample-words.ts`). It keeps what the
 * template wrote, so a switch back restores it and a value the framework
 * binds later is read as new words, not as its own writing. Everything
 * outside a sample region, and anything marked `data-sc-prose` or
 * `data-sc-verbatim` inside one, stays as written.
 *
 * What it cannot reach is a value an element computes from its inputs (a
 * date an element formats, initials cut from a name): a page binds those
 * with `locale()` and `say()`.
 *
 * It stops watching when its injector is destroyed. Two of them watching
 * one document in two languages would each read the other's writing as new
 * words and answer it, without end: a test bed makes a fresh root injector
 * for every test, and the observers of the tests before it froze the
 * showcase's unit tests in CI, where the files run in another order.
 */
@Injectable({ providedIn: 'root' })
export class SampleLanguage {
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView;

  readonly language = signal<SampleLanguageCode>(this.stored());
  /** The locale an element formats in (`uiLocale`). */
  readonly locale = computed(() => this.language());

  private readonly words = signal<SampleWordTable | null>(null);
  private readonly texts = new WeakMap<Node, Kept>();
  private readonly attributes = new WeakMap<Element, Map<string, Kept>>();
  private observer: MutationObserver | null = null;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.observer?.disconnect();
      this.observer = null;
    });
    effect(() => {
      const language = this.language();
      const table = this.words();
      try {
        this.window?.localStorage?.setItem?.(LANGUAGE_KEY, language);
      } catch {
        // Persistence is a convenience; a private window goes without.
      }
      if (table !== null) untracked(() => this.sayEverything());
    });
  }

  /** `bg` or `en`, whichever the samples speak now. */
  say(bg: string, en: string): string {
    return this.language() === 'bg' ? bg : en;
  }

  /** A demo's markup with its words in the samples' language. */
  inCode(source: string): string {
    const table = this.words();
    return table === null
      ? source
      : SampleWords.inCode(table, source, this.language());
  }

  set(language: SampleLanguageCode): void {
    this.language.set(language);
  }

  /** Loads the pairs and starts watching the page. Called once, at start. */
  async start(): Promise<void> {
    const { SAMPLE_WORD_PAIRS } = await import('./sample-words.table');
    // Destroyed while the words were on their way: nothing to watch for.
    if (this.destroyed) return;
    this.words.set(SampleWords.table(SAMPLE_WORD_PAIRS));
    this.watch();
  }

  private watch(): void {
    const Observer = this.window?.MutationObserver;
    if (this.observer !== null || Observer === undefined) return;
    const observer = new Observer((records) => {
      for (const record of records) {
        if (record.type === 'characterData') {
          this.sayText(record.target);
        } else if (record.type === 'attributes') {
          if (record.attributeName !== null) {
            this.sayAttribute(record.target as Element, record.attributeName);
          }
        } else {
          for (const node of record.addedNodes) this.sayTree(node);
        }
      }
    });
    this.observer = observer;
    observer.observe(this.document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...WORDED],
    });
    this.sayEverything();
  }

  private sayEverything(): void {
    for (const region of this.document.querySelectorAll(`[${SAMPLE}]`)) {
      this.sayTree(region);
    }
  }

  private sayTree(root: Node): void {
    if (root.nodeType === 3) {
      this.sayText(root);
      return;
    }
    if (root.nodeType !== 1) return;
    const element = root as Element;
    this.sayElement(element);
    const walker = this.document.createTreeWalker(element, 5);
    for (
      let node = walker.nextNode();
      node !== null;
      node = walker.nextNode()
    ) {
      if (node.nodeType === 3) this.sayText(node);
      else this.sayElement(node as Element);
    }
  }

  private sayElement(element: Element): void {
    if (element.hasAttribute(SAMPLE)) {
      element.setAttribute('lang', this.language());
    }
    for (const name of WORDED) {
      if (element.hasAttribute(name)) this.sayAttribute(element, name);
    }
  }

  private sayText(node: Node): void {
    const table = this.words();
    const now = node.nodeValue;
    if (table === null || now === null || !this.inSample(node.parentElement)) {
      return;
    }
    const kept = this.texts.get(node);
    // Its own writing coming back from the observer is not new words.
    const original =
      kept !== undefined && kept.written === now ? kept.original : now;
    const said = this.said(table, original);
    this.texts.set(node, { original, written: said });
    if (said !== now) node.nodeValue = said;
  }

  private sayAttribute(element: Element, name: string): void {
    const table = this.words();
    const now = element.getAttribute(name);
    if (table === null || now === null || !this.inSample(element)) return;
    let kept = this.attributes.get(element);
    if (kept === undefined) {
      kept = new Map();
      this.attributes.set(element, kept);
    }
    const before = kept.get(name);
    const original =
      before !== undefined && before.written === now ? before.original : now;
    const said = this.said(table, original);
    kept.set(name, { original, written: said });
    if (said !== now) element.setAttribute(name, said);
  }

  private said(table: SampleWordTable, original: string): string {
    return SampleWords.say(table, original, this.language()) ?? original;
  }

  private inSample(element: Element | null): boolean {
    return element?.closest(NEAREST)?.hasAttribute(SAMPLE) === true;
  }

  private stored(): SampleLanguageCode {
    try {
      const stored = this.window?.localStorage?.getItem?.(LANGUAGE_KEY);
      return stored === 'en' ? 'en' : 'bg';
    } catch {
      return 'bg';
    }
  }
}
