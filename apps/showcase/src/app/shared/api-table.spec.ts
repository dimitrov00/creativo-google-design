import { codeBreaks } from './api-table';

describe('codeBreaks', () => {
  const samples = [
    "Exclude<UiSheetPresentationSizing, 'fitted'>",
    'string | ((position: number, length: number) => string)',
    'RichText.BODY_MAX_CHARS',
    'uiSharedBackgroundVisibility',
    "'linearCapacity'",
    'readonly UiMark[]',
    'boolean',
  ];

  it('loses nothing: the pieces read back as the code', () => {
    for (const code of samples) expect(codeBreaks(code).join('')).toBe(code);
  });

  it('cuts after a mark that closes a part and at the humps of a long word', () => {
    expect(codeBreaks("Exclude<UiSheetPresentationSizing, 'fitted'>")).toEqual([
      'Exclude<',
      'Ui',
      'Sheet',
      'Presentation',
      'Sizing,',
      " 'fitted'>",
    ]);
    expect(codeBreaks('RichText.BODY_MAX_CHARS')).toEqual([
      'RichText.',
      'BODY_',
      'MAX_',
      'CHARS',
    ]);
    expect(codeBreaks("'linearCapacity'")).toEqual(["'linear", "Capacity'"]);
    expect(codeBreaks('uiSharedBackgroundVisibility')).toEqual([
      'ui',
      'Shared',
      'Background',
      'Visibility',
    ]);
  });

  it('keeps a word of under fourteen letters whole', () => {
    expect(codeBreaks('UiControlSize | undefined')).toEqual([
      'UiControlSize |',
      ' undefined',
    ]);
    expect(codeBreaks("'automatic'")).toEqual(["'automatic'"]);
    expect(codeBreaks('boolean')).toEqual(['boolean']);
  });

  it('never cuts at an edge, and has no piece for no code', () => {
    expect(codeBreaks('Promise<')).toEqual(['Promise<']);
    expect(codeBreaks('')).toEqual([]);
  });

  it('answers the same code the same way', () => {
    for (const code of samples) {
      expect(codeBreaks(code)).toEqual(codeBreaks(code));
    }
  });
});
