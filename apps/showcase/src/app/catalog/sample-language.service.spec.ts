import { TestBed } from '@angular/core/testing';
import { SampleLanguage } from './sample-language.service';

/** The observer answers in a microtask; effects flush with the test bed. */
const settled = async (): Promise<void> => {
  TestBed.tick();
  await Promise.resolve();
  await Promise.resolve();
};

const piece = (selector: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`no ${selector} in the fixture`);
  return found;
};

describe('SampleLanguage', () => {
  let samples: SampleLanguage;
  let region: HTMLElement;
  let label: HTMLElement;
  let caption: HTMLElement;
  let outside: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    document.body.innerHTML = `
      <p id="outside">Book now</p>
      <div data-sc-sample>
        <button id="label" aria-label="Book now">
          Book now
        </button>
        <p id="caption" data-sc-prose>Book now</p>
      </div>`;
    region = piece('[data-sc-sample]');
    label = piece('#label');
    caption = piece('#caption');
    outside = piece('#outside');
    samples = TestBed.inject(SampleLanguage);
    await samples.start();
    await settled();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('speaks Bulgarian first, in the sample and in what it is called', () => {
    expect(samples.language()).toBe('bg');
    expect(label.textContent?.trim()).toBe('Запази час');
    expect(label.getAttribute('aria-label')).toBe('Запази час');
    expect(region.getAttribute('lang')).toBe('bg');
  });

  it('leaves the documentation as written, also inside a sample', () => {
    expect(outside.textContent).toBe('Book now');
    expect(caption.textContent).toBe('Book now');
  });

  it('puts back what the template wrote when the language is its own', async () => {
    samples.set('en');
    await settled();
    expect(label.textContent?.trim()).toBe('Book now');
    expect(label.getAttribute('aria-label')).toBe('Book now');
    expect(region.getAttribute('lang')).toBe('en');
    samples.set('bg');
    await settled();
    expect(label.textContent?.trim()).toBe('Запази час');
  });

  it('reads a value bound later as new words, and what is added later too', async () => {
    const words = label.firstChild;
    if (words !== null) words.nodeValue = 'Save';
    label.setAttribute('aria-label', 'Save');
    const added = document.createElement('span');
    added.textContent = 'Done';
    region.append(added);
    await settled();
    expect(label.textContent).toBe('Запази');
    expect(label.getAttribute('aria-label')).toBe('Запази');
    expect(added.textContent).toBe('Готово');
    samples.set('en');
    await settled();
    expect(label.textContent).toBe('Save');
    expect(added.textContent).toBe('Done');
  });

  it('stops watching when its injector is destroyed', async () => {
    // Every test bed starts a service: one left watching beside the next,
    // in the other language, would rewrite its words forever.
    TestBed.resetTestingModule();
    const added = document.createElement('span');
    added.textContent = 'Done';
    region.append(added);
    label.setAttribute('aria-label', 'Save');
    await settled();
    expect(added.textContent).toBe('Done');
    expect(label.getAttribute('aria-label')).toBe('Save');
  });

  it('says a demo’s markup in the samples’ language, and picks between two', () => {
    expect(samples.inCode('<span>Book now</span>')).toBe(
      '<span>Запази час</span>',
    );
    expect(samples.say('Иван', 'Ivan')).toBe('Иван');
    expect(samples.locale()).toBe('bg');
  });
});
