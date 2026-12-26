import { CodeTone, highlight } from './highlight';

const tonesOf = (code: string): readonly string[] =>
  highlight(code)
    .filter((run) => run.text.trim() !== '')
    .map((run) => `${run.tone}:${run.text.trim()}`);

describe('highlight', () => {
  let sample: string;

  beforeEach(() => {
    sample = '<button uiButton [uiLoading]="true">Book now</button>';
  });

  it('loses nothing: the runs read back as the code', () => {
    const template = `@for (size of sizes; track size) {\n  ${sample}\n}`;
    expect(
      highlight(template)
        .map((run) => run.text)
        .join(''),
    ).toBe(template);
    const script = "import { UiButton } from '@creativo/ui/menus-and-actions';";
    expect(
      highlight(script)
        .map((run) => run.text)
        .join(''),
    ).toBe(script);
  });

  it('sets a tag, its attribute names and their values apart', () => {
    expect(tonesOf(sample)).toEqual([
      'MARK:<',
      'TAG:button',
      'NAME:uiButton',
      'NAME:[uiLoading]',
      'MARK:=',
      'VALUE:"true"',
      'MARK:>',
      'PLAIN:Book now',
      'MARK:</',
      'TAG:button',
      'MARK:>',
    ]);
  });

  it('marks control flow and interpolation outside a tag', () => {
    const tones = tonesOf('@if (open()) { <i>{{ label() }}</i> }');
    expect(tones).toContain('KEYWORD:@if');
    expect(tones).toContain('VALUE:{{ label() }}');
  });

  it('keeps quoted words in text as text', () => {
    const run = highlight('<p>say "hello"</p>').find((entry) =>
      entry.text.includes('hello'),
    );
    expect(run?.tone).toBe(CodeTone.Plain);
  });

  it('reads an import line as a script', () => {
    expect(
      tonesOf("import { UiButton } from '@creativo/ui/menus-and-actions';"),
    ).toEqual([
      'KEYWORD:import',
      'MARK:{',
      'PLAIN:UiButton',
      'MARK:}',
      'KEYWORD:from',
      "VALUE:'@creativo/ui/menus-and-actions'",
      'MARK:;',
    ]);
  });
});
