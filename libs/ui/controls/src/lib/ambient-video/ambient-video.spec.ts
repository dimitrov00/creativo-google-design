import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiAmbientVideo } from './ambient-video';

@Component({
  imports: [UiAmbientVideo],
  template: `<ui-ambient-video
    [uiSrc]="'/hero.mp4'"
    [uiPoster]="'/work/landing-poster.jpg'"
    [uiLabel]="label()"
    [uiPaused]="paused()"
  />`,
})
class HostComponent {
  readonly label = signal<string | undefined>(undefined);
  readonly paused = signal(false);
}

describe('UiAmbientVideo', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  });

  const host = (): HTMLElement =>
    fixture.nativeElement.querySelector('ui-ambient-video');

  it('renders the poster under a muted looping inline video', () => {
    fixture.detectChanges();
    const el = host();
    expect(el.classList.contains('ui-ambient-video')).toBe(true);
    expect(el.getAttribute('data-state')).toBe('idle');
    const poster = el.querySelector<HTMLImageElement>(
      '.ui-ambient-video__poster',
    );
    expect(poster?.getAttribute('src')).toBe('/work/landing-poster.jpg');
    expect(poster?.getAttribute('alt')).toBe('');
    const video = el.querySelector<HTMLVideoElement>(
      '.ui-ambient-video__video',
    );
    expect(video?.getAttribute('src')).toBe('/hero.mp4');
    expect(video?.hasAttribute('muted')).toBe(true);
    expect(video?.hasAttribute('loop')).toBe(true);
    expect(video?.hasAttribute('playsinline')).toBe(true);
    // Only what plays is downloaded: never the whole film up front.
    expect(video?.getAttribute('preload')).toBe('metadata');
  });

  it('stamps data-state="loaded" once the first frame is decodable', () => {
    fixture.detectChanges();
    host()
      .querySelector('.ui-ambient-video__video')
      ?.dispatchEvent(new Event('loadeddata'));
    fixture.detectChanges();
    expect(host().getAttribute('data-state')).toBe('loaded');
  });

  it('is decorative by default, a labelled img when uiLabel is set', async () => {
    fixture.detectChanges();
    expect(host().getAttribute('aria-hidden')).toBe('true');
    expect(host().getAttribute('role')).toBeNull();

    fixture.componentInstance.label.set('Studio ambience');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host().getAttribute('aria-hidden')).toBeNull();
    expect(host().getAttribute('role')).toBe('img');
    expect(host().getAttribute('aria-label')).toBe('Studio ambience');
  });
});

/*
 * ── WHEN THE FILM MAY RUN, AND WHO MAY STOP IT ───────────────────────
 * jsdom plays nothing (`play` and `pause` are unimplemented there), so the
 * element's two verbs are stood in for and counted. What is held here is
 * the element's promise: no film is fetched or played for a visitor who
 * asked for less motion or less data, and the owner can stop one that runs.
 */
describe('UiAmbientVideo · playing, pausing and standing still', () => {
  let fixture: ComponentFixture<HostComponent>;
  let play: ReturnType<typeof vi.spyOn>;
  let pause: ReturnType<typeof vi.spyOn>;
  /** Every address a `<video>` was ever given, however briefly. */
  let fetched: string[];

  const host = (): HTMLElement =>
    fixture.nativeElement.querySelector('ui-ambient-video');
  const video = (): HTMLVideoElement | null => host().querySelector('video');

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** What `navigator.connection` answers; `undefined` takes the API away. */
  function connection(value: { saveData: boolean } | undefined): void {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value,
    });
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    pause = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockReturnValue(undefined);
    fetched = [];
    const setAttribute = Element.prototype.setAttribute;
    vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
      this: Element,
      name: string,
      value: string,
    ) {
      if (this instanceof HTMLVideoElement && name === 'src') {
        fetched.push(value);
      }
      setAttribute.call(this, name, value);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    connection(undefined);
  });

  it('plays the film, muted, once the browser has been asked', async () => {
    await render();
    expect(video()?.getAttribute('src')).toBe('/hero.mp4');
    expect(video()?.muted).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
  });

  /* A `play()` on an element handed its `src` afterwards is interrupted by
     the load that `src` starts, and the film would sit on its first frame. */
  it('gives the film its address before it is told to play', async () => {
    const addressAtPlay: (string | null)[] = [];
    play.mockImplementation(function (this: HTMLMediaElement) {
      addressAtPlay.push(this.getAttribute('src'));
      return Promise.resolve();
    });
    await render();
    expect(addressAtPlay).toEqual(['/hero.mp4']);
  });

  it('renders the poster alone under reduced motion, and never fetches the film', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
    }));
    await render();

    expect(video()).toBeNull();
    expect(host().querySelector('.ui-ambient-video__poster')).not.toBeNull();
    expect(host().getAttribute('data-state')).toBe('idle');
    expect(play).not.toHaveBeenCalled();
    // The element was in the first render; its address never was.
    expect(fetched).toEqual([]);
  });

  it('renders the poster alone for a visitor saving data, and never fetches the film', async () => {
    connection({ saveData: true });
    await render();

    expect(video()).toBeNull();
    expect(host().querySelector('.ui-ambient-video__poster')).not.toBeNull();
    expect(play).not.toHaveBeenCalled();
    expect(fetched).toEqual([]);
  });

  it('plays where the data saver is off, or the browser has no such switch', async () => {
    connection({ saveData: false });
    await render();
    expect(play).toHaveBeenCalledTimes(1);
    expect(fetched).toEqual(['/hero.mp4']);
  });

  it('stops on `uiPaused` and runs again when it clears, the film kept', async () => {
    await render();
    const film = video();

    fixture.componentInstance.paused.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);

    fixture.componentInstance.paused.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(play).toHaveBeenCalledTimes(2);
    // The same element: paused, not thrown away.
    expect(video()).toBe(film);
  });

  it('never starts a film that is paused from the outset', async () => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.paused.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(play).not.toHaveBeenCalled();
    expect(video()).not.toBeNull();
    expect(host().getAttribute('data-state')).toBe('idle');
  });

  it('keeps the film when a pause interrupts its start, and drops it when the browser refuses autoplay', async () => {
    play.mockRejectedValueOnce(new DOMException('interrupted', 'AbortError'));
    await render();
    fixture.detectChanges();
    expect(video()).not.toBeNull();

    // Resumed, and this time the browser says no.
    play.mockRejectedValueOnce(new DOMException('refused', 'NotAllowedError'));
    fixture.componentInstance.paused.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentInstance.paused.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();

    expect(video()).toBeNull();
    expect(host().querySelector('.ui-ambient-video__poster')).not.toBeNull();
  });
});
