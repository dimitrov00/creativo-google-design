import { sheetTabTarget } from './sheet-behavior';

describe('sheetTabTarget', () => {
  let dialog: HTMLElement;
  let name: HTMLElement;
  let note: HTMLElement;
  let save: HTMLElement;
  let stops: readonly HTMLElement[];

  beforeEach(() => {
    document.body.innerHTML = `
      <button id="behind">Behind the sheet</button>
      <div id="dialog" tabindex="-1">
        <input id="name" />
        <span id="words" tabindex="-1">A row focused by a script</span>
        <textarea id="note"></textarea>
        <button id="save">Save</button>
      </div>`;
    const piece = (id: string): HTMLElement => {
      const found = document.getElementById(id);
      if (found === null) throw new Error(`no #${id} in the fixture`);
      return found;
    };
    dialog = piece('dialog');
    name = piece('name');
    note = piece('note');
    save = piece('save');
    stops = [name, note, save];
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('wraps from the last stop to the first, and back', () => {
    expect(sheetTabTarget(stops, save, false)).toBe(name);
    expect(sheetTabTarget(stops, name, true)).toBe(save);
  });

  it('leaves a move between two stops to the browser', () => {
    expect(sheetTabTarget(stops, name, false)).toBeNull();
    expect(sheetTabTarget(stops, note, true)).toBeNull();
    expect(sheetTabTarget(stops, note, false)).toBeNull();
  });

  it('sends Shift+Tab from the surface itself to the last stop, not out of the sheet', () => {
    expect(sheetTabTarget(stops, dialog, true)).toBe(save);
    expect(sheetTabTarget(stops, dialog, false)).toBeNull();
  });

  it('judges a focused piece that is not a stop by where it stands', () => {
    const words = document.getElementById('words');
    expect(sheetTabTarget(stops, words, false)).toBeNull();
    expect(sheetTabTarget(stops, words, true)).toBeNull();
  });

  it('pulls a focus that got behind the sheet back inside', () => {
    const behind = document.getElementById('behind');
    expect(sheetTabTarget(stops, behind, true)).toBe(save);
  });

  it('has no answer with nothing to land on', () => {
    expect(sheetTabTarget([], dialog, false)).toBeNull();
    expect(sheetTabTarget(stops, null, false)).toBeNull();
  });
});
