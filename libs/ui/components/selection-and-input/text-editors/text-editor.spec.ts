import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiTextEditor, type UiTextEditorWords } from './text-editor';
import type { Editor } from '@tiptap/core';
import { ProgramImageId } from '@creativo/domains/foundation/primitives';
import type { UiRichImageUpload } from './text-editor.model';

const WORDS: UiTextEditorWords = {
  toolbar: 'Formatting',
  paragraph: 'Text',
  heading1: 'Heading',
  heading2: 'Subheading',
  bold: 'Bold',
  italic: 'Italic',
  bulletList: 'Bulleted list',
  orderedList: 'Numbered list',
  quote: 'Quote',
  link: 'Link',
  undo: 'Undo',
  redo: 'Redo',
  linkAddress: 'Link address',
  linkPlaceholder: 'creativo.example',
  linkApply: 'Done',
  linkRemove: 'Remove link',
  linkInvalid: 'That is not an address.',
  image: 'Picture',
  imageAlt: 'Picture description',
  imageAltPlaceholder: 'What the picture shows',
  imageRemove: 'Remove the picture',
  lineHint: 'Write, or press ‘/’ for commands…',
  slashMenu: 'Commands',
  slashBlocks: 'Basic blocks',
  slashInsert: 'Insert',
  slashSearch: 'Type to search…',
  slashEmpty: 'Nothing matches.',
  slashClose: 'Close menu',
};

/** A screen touched rather than pointed at, as `matchMedia` reports it. */
function touchScreen(): () => void {
  const before = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === '(hover: none) and (pointer: coarse)',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  return () => {
    window.matchMedia = before;
  };
}

@Component({
  imports: [UiTextEditor],
  template: `<ui-text-editor
    [uiMarkdown]="markdown()"
    [uiWords]="words"
    [uiMaxChars]="max()"
    [uiDisabled]="disabled()"
    [uiImageUpload]="upload()"
    [uiImageSource]="source()"
    [uiLabel]="label()"
    uiPlaceholder="Tell the story"
    (uiMarkdownChange)="answers.push($event); markdown.set($event)"
  />`,
})
class HostComponent {
  words = WORDS;
  label = signal('Description');
  markdown = signal('');
  max = signal(20_000);
  disabled = signal(false);
  answers: string[] = [];
  uploaded: File[] = [];
  /** What the next upload answers. */
  next: UiRichImageUpload = {
    imageId: ProgramImageId.of('act-0123_1600x900'),
    refusal: null,
  };
  upload = signal<((file: File) => Promise<UiRichImageUpload>) | null>(null);
  source = signal<((imageId: string) => string | null) | null>(null);

  takeUploads(): void {
    this.upload.set(async (file) => {
      this.uploaded.push(file);
      return this.next;
    });
  }
}

describe('UiTextEditor', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HTMLElement;

  // jsdom lays nothing out: a focused editor scrolling its caret into
  // view asks a range for boxes it does not have.
  const rangeRects = Range.prototype.getClientRects;
  const rangeBox = Range.prototype.getBoundingClientRect;
  beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
  });
  afterAll(() => {
    Range.prototype.getClientRects = rangeRects;
    Range.prototype.getBoundingClientRect = rangeBox;
  });

  /** The editor library is fetched on demand: wait until the surface holds it. */
  async function ready(markdown = ''): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.markdown.set(markdown);
    fixture.detectChanges();
    host = fixture.nativeElement.querySelector('ui-text-editor');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.hasAttribute('data-ready')).toBe(true);
    });
  }

  const content = (): HTMLElement =>
    host.querySelector('.ui-text-editor__content') as HTMLElement;
  const tool = (id: string): HTMLButtonElement =>
    host.querySelector(`[data-testid="rich-tool-${id}"]`) as HTMLButtonElement;
  /** The tools: `ui-menu`'s toolbar, over the selection or the keyboard. */
  const tools = (): HTMLElement =>
    host.querySelector('[data-testid="rich-tools"]') as HTMLElement;
  const toolsUp = (): boolean => tools().hasAttribute('data-open');
  /**
   * A tool's accessible name: its `ui-label`'s title, which stays in the
   * accessibility tree when only the glyph shows — or null when there is no
   * title or something above it hides it from assistive tech.
   */
  const nameOf = (el: Element | null | undefined): string | null => {
    const title = el?.querySelector('.ui-label__title');
    return title && title.closest('[aria-hidden="true"]') === null
      ? (title.textContent?.trim() ?? null)
      : null;
  };
  const lastAnswer = (): string | undefined =>
    fixture.componentInstance.answers.at(-1);
  /** The editor library behind the surface (it hangs itself on its DOM). */
  const library = (): Editor =>
    (content() as unknown as { editor: Editor }).editor;

  /** Selects every word of the text: Ctrl+A in the focused editor. */
  function selectAll(): void {
    content().focus();
    content().dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'a',
        code: 'KeyA',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    fixture.detectChanges();
  }

  function press(button: HTMLElement): void {
    button.click();
    fixture.detectChanges();
  }

  it('takes the name its host changes (another language), not only the first', async () => {
    await ready('Fades');
    expect(content().getAttribute('aria-label')).toBe('Description');
    fixture.componentInstance.label.set('Описание');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(content().getAttribute('aria-label')).toBe('Описание');
  });

  it('draws a stored description as the page will: its blocks in the system’s own classes', async () => {
    await ready(
      '# What you do\n\nA **chair** in [Center](/locations).\n\n- Fades\n- Beards\n\n> Show us.',
    );

    const surface = content();
    expect(surface.classList.contains('ui-rich-text')).toBe(true);
    expect(surface.getAttribute('role')).toBe('textbox');
    expect(surface.getAttribute('aria-label')).toBe('Description');
    const heading = surface.querySelector('[role="heading"]');
    expect(heading?.textContent).toBe('What you do');
    expect(heading?.getAttribute('aria-level')).toBe('2');
    expect(surface.querySelector('strong')?.textContent).toBe('chair');
    expect(surface.querySelector('a')?.getAttribute('href')).toBe('/locations');
    expect(
      Array.from(surface.querySelectorAll('ul > li'), (li) => li.textContent),
    ).toEqual(['Fades', 'Beards']);
    expect(surface.querySelector('blockquote')?.textContent).toBe('Show us.');
    // Opening a description is not an edit.
    expect(fixture.componentInstance.answers).toEqual([]);
  });

  it('is a bare page: no tools stand over the text until words are chosen', async () => {
    await ready('Fades');
    content().focus();
    fixture.detectChanges();

    // The toolbar stays mounted, hidden, as every `ui-menu` surface does.
    expect(toolsUp()).toBe(false);

    selectAll();

    expect(toolsUp()).toBe(true);
    expect(tools().querySelector('[role="toolbar"]')).not.toBeNull();
  });

  it('names every tool over the chosen words for a reader, in a toolbar', async () => {
    await ready('Fades');
    selectAll();

    const bar = tools().querySelector('[role="toolbar"]');
    expect(bar?.getAttribute('aria-label')).toBe('Formatting');
    expect(Array.from(bar?.querySelectorAll('button') ?? [], nameOf)).toEqual([
      'Heading',
      'Subheading',
      'Bold',
      'Italic',
      'Bulleted list',
      'Numbered list',
      'Quote',
      'Link',
    ]);
  });

  it('puts its tools away when the focus leaves the editor', async () => {
    await ready('Fades');
    selectAll();
    expect(toolsUp()).toBe(true);

    content().dispatchEvent(
      new FocusEvent('focusout', { bubbles: true, relatedTarget: null }),
    );
    fixture.detectChanges();

    expect(toolsUp()).toBe(false);
  });

  it('draws its hints in the text: the host’s while empty, the «/» on an empty line', async () => {
    await ready('');
    expect(
      content()
        .querySelector('.is-editor-empty')
        ?.getAttribute('data-placeholder'),
    ).toBe('Tell the story');

    content().focus();
    library().commands.insertContent('Fades');
    library().commands.enter();
    fixture.detectChanges();

    expect(host.hasAttribute('data-focused')).toBe(true);
    expect(
      content().querySelector('.is-empty')?.getAttribute('data-placeholder'),
    ).toBe('Write, or press ‘/’ for commands…');
  });

  it('opens the address row over the caret on ⌘K', async () => {
    await ready('Fades');
    content().focus();

    const shortcut = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    content().dispatchEvent(shortcut);
    fixture.detectChanges();

    expect(shortcut.defaultPrevented).toBe(true);
    expect(toolsUp()).toBe(true);
    expect(host.querySelector('[data-testid="rich-link"]')).not.toBeNull();
  });

  it('answers Markdown when a tool sets the chosen words, and lights the tool', async () => {
    await ready('Fades and beards');
    selectAll();

    press(tool('bold'));

    expect(lastAnswer()).toBe('**Fades and beards**');
    expect(tool('bold').getAttribute('aria-pressed')).toBe('true');

    press(tool('heading1'));
    expect(lastAnswer()).toBe('# **Fades and beards**');
    expect(tool('heading1').getAttribute('aria-pressed')).toBe('true');

    press(tool('bullet-list'));
    expect(lastAnswer()).toBe('- **Fades and beards**');
  });

  it('undoes and redoes from the keyboard', async () => {
    await ready('Fades');
    selectAll();
    press(tool('italic'));
    expect(lastAnswer()).toBe('*Fades*');

    const key = (init: KeyboardEventInit) =>
      content().dispatchEvent(
        new KeyboardEvent('keydown', {
          bubbles: true,
          cancelable: true,
          ctrlKey: true,
          ...init,
        }),
      );
    key({ key: 'z', code: 'KeyZ' });
    fixture.detectChanges();
    expect(lastAnswer()).toBe('Fades');

    key({ key: 'z', code: 'KeyZ', shiftKey: true });
    fixture.detectChanges();
    expect(lastAnswer()).toBe('*Fades*');
  });

  it('puts a link on the chosen words from the address row, reading what was typed as an address', async () => {
    await ready('our courses');
    selectAll();
    press(tool('link'));

    const address = host.querySelector(
      '[data-testid="rich-link-address"]',
    ) as HTMLInputElement;
    address.value = 'creativo.example/courses';
    address.dispatchEvent(new Event('input'));
    (
      host.querySelector('[data-testid="rich-link"]') as HTMLFormElement
    ).dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();

    expect(lastAnswer()).toBe(
      '[our courses](https://creativo.example/courses)',
    );
    expect(host.querySelector('[data-testid="rich-link"]')).toBeNull();
  });

  it('says so when what was typed is no address, and changes nothing', async () => {
    await ready('our courses');
    selectAll();
    press(tool('link'));

    const address = host.querySelector(
      '[data-testid="rich-link-address"]',
    ) as HTMLInputElement;
    address.value = 'javascript:alert(1)';
    address.dispatchEvent(new Event('input'));
    (
      host.querySelector('[data-testid="rich-link"]') as HTMLFormElement
    ).dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();

    expect(host.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'That is not an address.',
    );
    expect(address.getAttribute('aria-invalid')).toBe('true');
    expect(fixture.componentInstance.answers).toEqual([]);
  });

  it('takes a text handed in from outside, and does not answer it back', async () => {
    await ready('Български текст');

    fixture.componentInstance.markdown.set('## English text');
    fixture.detectChanges();

    expect(content().querySelector('[role="heading"]')?.textContent).toBe(
      'English text',
    );
    expect(fixture.componentInstance.answers).toEqual([]);
  });

  it('counts the Markdown against the limit and marks the field when it is over', async () => {
    await ready('Fades');
    const count = host.querySelector('[data-testid="rich-count"]');
    expect(count?.textContent?.replace(/\s+/g, ' ').trim()).toBe('5 / 20000');
    expect(host.hasAttribute('data-invalid')).toBe(false);

    fixture.componentInstance.max.set(4);
    fixture.detectChanges();

    expect(count?.hasAttribute('data-over')).toBe(true);
    expect(host.hasAttribute('data-invalid')).toBe(true);
  });

  it('pastes from outside as plain text, never as markup', async () => {
    await ready('');
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: {
        getData: (kind: string) =>
          kind === 'text/plain'
            ? 'Plain words'
            : '<b onclick="x()">Plain</b> <img src=x onerror=alert(1)> words',
      },
    });

    content().dispatchEvent(paste);
    fixture.detectChanges();

    expect(paste.defaultPrevented).toBe(true);
    expect(lastAnswer()).toBe('Plain words');
    expect(content().querySelector('b, img')).toBeNull();
  });

  describe('pictures', () => {
    const PNG = new File(['x'], 'chair.png', { type: 'image/png' });

    /** Picks files in the toolbar's hidden picker. */
    function pick(files: readonly File[]): void {
      const picker = host.querySelector(
        '[data-testid="rich-image-file"]',
      ) as HTMLInputElement;
      Object.defineProperty(picker, 'files', {
        value: files,
        configurable: true,
      });
      picker.dispatchEvent(new Event('change'));
    }

    async function settled(check: () => void): Promise<void> {
      await vi.waitFor(() => {
        fixture.detectChanges();
        check();
      });
    }

    it('uploads a picked file and names the picture in the text', async () => {
      await ready('Words');
      fixture.componentInstance.takeUploads();
      fixture.componentInstance.source.set((id) => `/media/${id}`);
      fixture.detectChanges();

      pick([PNG]);

      await settled(() =>
        expect(lastAnswer()).toContain('![](act-0123_1600x900)'),
      );
      expect(fixture.componentInstance.uploaded).toEqual([PNG]);
      const frame = content().querySelector<HTMLElement>(
        '.ui-text-editor__image',
      );
      expect(frame?.style.aspectRatio).toBe('1600 / 900');
      expect(frame?.querySelector('img')?.getAttribute('src')).toBe(
        '/media/act-0123_1600x900',
      );
    });

    it('puts a picture after the selection — never over it, and never inside a list item', async () => {
      await ready('- Fades\n- Beards');
      fixture.componentInstance.takeUploads();
      fixture.detectChanges();
      selectAll();

      pick([PNG]);

      await settled(() =>
        expect(lastAnswer()).toContain('![](act-0123_1600x900)'),
      );
      expect(lastAnswer()).toContain('- Fades\n- Beards');
      expect(content().querySelector('li .ui-text-editor__image')).toBeNull();
    });

    it('holds a stored picture’s place, and draws it when its address arrives', async () => {
      await ready('![The chair](act-0123_1600x900)');
      const frame = content().querySelector<HTMLElement>(
        '.ui-text-editor__image',
      );
      expect(frame?.hasAttribute('data-pending')).toBe(true);
      expect(frame?.querySelector('img')?.getAttribute('alt')).toBe(
        'The chair',
      );

      fixture.componentInstance.source.set((id) => `/media/${id}`);
      fixture.detectChanges();

      expect(frame?.hasAttribute('data-pending')).toBe(false);
      expect(frame?.querySelector('img')?.getAttribute('src')).toBe(
        '/media/act-0123_1600x900',
      );
    });

    it('says why a picture did not land, in the host’s words, and adds nothing', async () => {
      await ready('Words');
      fixture.componentInstance.takeUploads();
      fixture.componentInstance.next = {
        imageId: null,
        refusal: 'This picture cannot be used.',
      };
      fixture.detectChanges();

      pick([PNG]);

      await settled(() =>
        expect(
          host.querySelector('[data-testid="rich-image-refusal"]')?.textContent,
        ).toContain('This picture cannot be used.'),
      );
      expect(content().querySelector('.ui-text-editor__image')).toBeNull();
      expect(lastAnswer()).toBeUndefined();
    });

    it('takes a pasted picture file, and never the clipboard’s markup', async () => {
      await ready('');
      fixture.componentInstance.takeUploads();
      fixture.detectChanges();
      const paste = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(paste, 'clipboardData', {
        value: { files: [PNG], getData: () => '<img src=x onerror=x()>' },
      });

      content().dispatchEvent(paste);

      await settled(() => expect(lastAnswer()).toBe('![](act-0123_1600x900)'));
      expect(paste.defaultPrevented).toBe(true);
      expect(fixture.componentInstance.uploaded).toEqual([PNG]);
    });

    it('describes and removes the selected picture', async () => {
      await ready('Words');
      fixture.componentInstance.takeUploads();
      fixture.detectChanges();
      pick([PNG]);
      // A picture just put in is the selection: its row is open.
      await settled(() =>
        expect(
          host.querySelector('[data-testid="rich-image-alt"]'),
        ).not.toBeNull(),
      );

      const alt = host.querySelector(
        '[data-testid="rich-image-alt"]',
      ) as HTMLInputElement;
      alt.value = 'The chair';
      alt.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(lastAnswer()).toContain('![The chair](act-0123_1600x900)');

      press(
        host.querySelector('[data-testid="rich-image-remove"]') as HTMLElement,
      );
      expect(lastAnswer()).toBe('Words');
      expect(host.querySelector('[data-testid="rich-image-alt"]')).toBeNull();
    });
  });

  describe('the «/» menu', () => {
    /** Puts the caret at a position of the text. */
    function caretAt(position: number): void {
      library().commands.setTextSelection(position);
      fixture.detectChanges();
    }

    /** Types each character as the browser hands typed text to the editor. */
    function type(text: string): void {
      const { view } = library();
      for (const char of text) {
        const { from, to } = view.state.selection;
        const typed = () => view.state.tr.insertText(char, from, to);
        const handled = view.someProp('handleTextInput', (handle) =>
          handle(view, from, to, char, typed),
        );
        if (!handled) view.dispatch(typed());
      }
      fixture.detectChanges();
    }

    function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
      const event = new KeyboardEvent('keydown', {
        key: name,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      content().dispatchEvent(event);
      fixture.detectChanges();
      return event;
    }

    const menu = (): HTMLElement =>
      host.querySelector('[data-testid="rich-slash"]') as HTMLElement;
    const isOpen = (): boolean => menu().hasAttribute('data-open');
    const offered = (): string[] =>
      Array.from(
        menu().querySelectorAll(
          '[role="option"]:not([data-testid="rich-slash-close"]) .ui-text-editor__slash-label',
        ),
        (label) => label.textContent?.trim() ?? '',
      );
    const option = (id: string): HTMLElement =>
      menu().querySelector(`[data-testid="rich-slash-${id}"]`) as HTMLElement;
    const text = (): string => library().getText();

    it('opens at the caret when a / starts a line, offering what the editor makes, the text keeping the focus', async () => {
      await ready('');
      content().focus();

      type('/');

      expect(isOpen()).toBe(true);
      expect(offered()).toEqual([
        'Text',
        'Heading',
        'Subheading',
        'Bulleted list',
        'Numbered list',
        'Quote',
        'Link',
      ]);
      expect(option('heading1').textContent).toContain('#');
      const list = menu().querySelector('[role="listbox"]') as HTMLElement;
      expect(list.getAttribute('aria-label')).toBe('Commands');
      // Notion's sections, captioned, each naming its group of rows.
      expect(
        Array.from(list.querySelectorAll('[role="group"]'), (group) => [
          list.querySelector(`#${group.getAttribute('aria-labelledby')}`)
            ?.textContent,
          group.querySelectorAll('[role="option"]').length,
        ]),
      ).toEqual([
        ['Basic blocks', 6],
        ['Insert', 1],
      ]);
      // And a last row that closes it.
      expect(option('close').getAttribute('role')).toBe('option');
      expect(option('close').textContent).toContain('Close menu');
      // A quiet «Type to search…» after the /, until something is typed.
      expect(
        content()
          .querySelector('.ui-text-editor__slash-ghost')
          ?.getAttribute('data-placeholder'),
      ).toBe('Type to search…');
      // The combobox pattern, on the text itself.
      expect(content().getAttribute('role')).toBe('textbox');
      expect(content().getAttribute('aria-controls')).toBe(list.id);
      expect(content().getAttribute('aria-autocomplete')).toBe('list');
      expect(content().getAttribute('aria-activedescendant')).toBe(
        option('paragraph').id,
      );
      expect(option('paragraph').getAttribute('aria-selected')).toBe('true');
      expect(document.activeElement).toBe(content());
    });

    it('filters as words are typed after it, by their words or by the Markdown', async () => {
      await ready('');

      type('/SUB');
      expect(offered()).toEqual(['Subheading']);
      // The rows found stand on their own, uncaptioned; no ghost any more.
      expect(menu().querySelector('[role="group"]')).toBeNull();
      expect(
        content().querySelector('.ui-text-editor__slash-ghost'),
      ).toBeNull();

      key('Backspace');
      library().commands.deleteRange({ from: 2, to: 5 });
      type('l');
      expect(offered()).toEqual(['Link', 'Bulleted list', 'Numbered list']);

      library().commands.deleteRange({ from: 2, to: 3 });
      type('#');
      expect(offered()).toEqual(['Heading', 'Subheading']);
    });

    it('moves with the arrow keys and picks with Return: the / and its words go, and the block is made', async () => {
      await ready('Fades');
      caretAt(1);
      type('/');

      expect(key('ArrowDown').defaultPrevented).toBe(true);
      expect(content().getAttribute('aria-activedescendant')).toBe(
        option('heading1').id,
      );
      key('End');
      expect(option('close').getAttribute('aria-selected')).toBe('true');
      expect(content().getAttribute('aria-activedescendant')).toBe(
        option('close').id,
      );
      key('ArrowUp');
      expect(option('link').getAttribute('aria-selected')).toBe('true');
      key('ArrowDown');
      key('ArrowDown');
      expect(option('paragraph').getAttribute('aria-selected')).toBe('true');
      key('ArrowUp');
      key('Home');
      key('ArrowDown');
      expect(key('Enter').defaultPrevented).toBe(true);

      expect(lastAnswer()).toBe('# Fades');
      expect(isOpen()).toBe(false);
      expect(content().hasAttribute('aria-activedescendant')).toBe(false);
      expect(content().hasAttribute('aria-controls')).toBe(false);
    });

    it('picks with Tab as well — and «Text» takes a line out of its list', async () => {
      await ready('- Fades\n- Beards');
      caretAt(3);
      type('/text');

      key('Tab');

      expect(lastAnswer()).toBe('Fades\n\n- Beards');
    });

    it('picks with a press, keeping the focus in the text', async () => {
      await ready('Fades');
      content().focus();
      caretAt(1);
      type('/');
      const press = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });

      option('quote').dispatchEvent(press);
      option('quote').click();
      fixture.detectChanges();

      expect(press.defaultPrevented).toBe(true);
      expect(lastAnswer()).toBe('> Fades');
      expect(isOpen()).toBe(false);
      expect(document.activeElement).toBe(content());
    });

    it('makes a block that already is one stay so', async () => {
      await ready('- Fades');
      caretAt(3);
      type('/bul');

      key('Enter');

      expect(lastAnswer()).toBe('- Fades');
    });

    it('closes on Esc, leaves what was typed, and keeps the key from the sheet around it', async () => {
      await ready('');
      let reachedSheet = 0;
      const sheet = (event: KeyboardEvent) => {
        if (event.key === 'Escape') reachedSheet += 1;
      };
      host.addEventListener('keydown', sheet);
      type('/he');

      const escape = key('Escape');
      host.removeEventListener('keydown', sheet);

      expect(escape.defaultPrevented).toBe(true);
      expect(reachedSheet).toBe(0);
      expect(isOpen()).toBe(false);
      expect(lastAnswer()).toBe('/he');
      // That / opens it no more; Return is the text's own again.
      type('a');
      expect(isOpen()).toBe(false);
      key('Enter');
      expect(library().state.doc.childCount).toBe(2);
    });

    it('closes on a space straight after the /, and on a space once nothing matches', async () => {
      await ready('');

      type('/ ');
      expect(isOpen()).toBe(false);
      expect(text()).toBe('/ ');

      type('/xyz');
      expect(isOpen()).toBe(true);
      expect(offered()).toEqual([]);
      expect(
        menu().querySelector('[data-testid="rich-slash-empty"]')?.textContent,
      ).toContain('Nothing matches.');
      expect(content().hasAttribute('aria-activedescendant')).toBe(false);
      // Nothing to pick: Return is the text's, and the line it breaks
      // leaves the words.
      key('Enter');
      expect(library().state.doc.childCount).toBe(2);
      expect(isOpen()).toBe(false);
    });

    it('closes once words that find nothing go on past a space', async () => {
      await ready('');
      type('/xyz');

      type(' ');

      expect(isOpen()).toBe(false);
      expect(text()).toBe('/xyz ');
    });

    it('stays open past a space while the words still find a row', async () => {
      await ready('');

      type('/bulleted l');

      expect(isOpen()).toBe(true);
      expect(offered()).toEqual(['Bulleted list']);
    });

    it('never opens inside a word or an address', async () => {
      await ready('');

      type('and/or https://creativo.example');

      expect(isOpen()).toBe(false);
    });

    it('never opens from a paste, and a paste closes it', async () => {
      await ready('');
      const paste = (words: string) => {
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', {
          value: { getData: () => words },
        });
        content().dispatchEvent(event);
        fixture.detectChanges();
      };

      paste('/');
      expect(isOpen()).toBe(false);

      type(' /');
      expect(isOpen()).toBe(true);
      paste('head');
      expect(isOpen()).toBe(false);
    });

    it('closes when the caret leaves the words, opens no more on coming back, and closes on a press outside', async () => {
      await ready('Fades');
      caretAt(6);
      type(' /');
      expect(isOpen()).toBe(true);

      caretAt(1);
      expect(isOpen()).toBe(false);
      caretAt(8);
      expect(isOpen()).toBe(false);

      type(' /');
      expect(isOpen()).toBe(true);
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      fixture.detectChanges();
      expect(isOpen()).toBe(false);
      expect(text()).toBe('Fades / /');
    });

    it('closes from its last row, leaving what was typed', async () => {
      await ready('');
      type('/he');

      option('close').click();
      fixture.detectChanges();

      expect(isOpen()).toBe(false);
      expect(text()).toBe('/he');
      type('a');
      expect(isOpen()).toBe(false);
    });

    it('closes from its last row with Return too', async () => {
      await ready('');
      type('/');
      key('End');

      key('Enter');

      expect(isOpen()).toBe(false);
      expect(text()).toBe('/');
    });

    it('stays shut in a locked editor', async () => {
      await ready('');
      fixture.componentInstance.disabled.set(true);
      fixture.detectChanges();

      type('/');

      expect(isOpen()).toBe(false);
    });

    it('takes the words out and opens the address row for a link', async () => {
      await ready('');
      type('/link');

      key('Enter');

      expect(text()).toBe('');
      expect(host.querySelector('[data-testid="rich-link"]')).not.toBeNull();
    });

    it('offers a picture only when the host can take one, and a pick opens the picker', async () => {
      await ready('');
      type('/pic');
      expect(offered()).toEqual([]);
      key('Escape');
      library().commands.clearContent();

      fixture.componentInstance.takeUploads();
      fixture.detectChanges();
      const picker = host.querySelector(
        '[data-testid="rich-image-file"]',
      ) as HTMLInputElement;
      const opened = vi
        .spyOn(picker, 'click')
        .mockImplementation(() => undefined);
      type('/pic');
      expect(offered()).toEqual(['Picture']);

      key('Enter');

      expect(opened).toHaveBeenCalledTimes(1);
      expect(text()).toBe('');
    });
  });

  it('locks the text and offers no tools while disabled', async () => {
    await ready('Fades');
    selectAll();
    expect(toolsUp()).toBe(true);

    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();

    expect(toolsUp()).toBe(false);
    expect(content().getAttribute('contenteditable')).toBe('false');
  });

  describe('on a touch screen', () => {
    let restore: () => void = () => undefined;
    beforeEach(() => {
      restore = touchScreen();
    });
    afterEach(() => restore());

    it('rides the keyboard with every tool while the text is focused', async () => {
      await ready('Fades');
      fixture.componentInstance.takeUploads();
      fixture.detectChanges();
      expect(toolsUp()).toBe(false);

      content().focus();
      fixture.detectChanges();

      expect(toolsUp()).toBe(true);
      expect(tools().hasAttribute('data-keyboard')).toBe(true);
      expect(
        Array.from(tools().querySelectorAll('[role="toolbar"] button'), nameOf),
      ).toEqual([
        'Heading',
        'Subheading',
        'Bold',
        'Italic',
        'Bulleted list',
        'Numbered list',
        'Quote',
        'Link',
        'Picture',
        'Undo',
        'Redo',
      ]);
    });

    it('has no picture button until the host can take a picture', async () => {
      await ready('');
      content().focus();
      fixture.detectChanges();
      expect(tool('image')).toBeNull();

      fixture.componentInstance.takeUploads();
      fixture.detectChanges();
      expect(nameOf(tool('image'))).toBe('Picture');
    });

    it('undoes and redoes from the bar, and offers neither before anything was done', async () => {
      await ready('Fades');
      content().focus();
      fixture.detectChanges();
      expect(tool('undo').disabled).toBe(true);
      expect(tool('redo').disabled).toBe(true);
      selectAll();
      press(tool('italic'));
      expect(lastAnswer()).toBe('*Fades*');

      press(tool('undo'));
      expect(lastAnswer()).toBe('Fades');
      expect(tool('redo').disabled).toBe(false);

      press(tool('redo'));
      expect(lastAnswer()).toBe('*Fades*');
    });
  });
});
