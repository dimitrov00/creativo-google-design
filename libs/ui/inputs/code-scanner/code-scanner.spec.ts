import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CODE_SCANNER_DETECTOR,
  CODE_SCANNER_MEDIA,
  UiCodeScanner,
  type CodeDetection,
  type CodeScannerState,
} from './code-scanner';

@Component({
  imports: [UiCodeScanner],
  template: `
    <ui-code-scanner
      [uiInterval]="50"
      uiStarting="Пускам камерата…"
      uiScanning="Търся код…"
      uiDenied="Няма достъп до камерата."
      uiUnsupported="Това устройство не сканира."
      (uiDetected)="codes.push($event)"
      (uiStateChange)="states.push($event)"
    />
  `,
})
class Host {
  codes: string[] = [];
  states: CodeScannerState[] = [];
}

type Media = () => Promise<MediaStream>;
type Detector =
  | ((formats: readonly string[]) => {
      detect: () => Promise<readonly CodeDetection[]>;
    })
  | null;

/** Lets the scanner's own awaits settle without a real clock. */
async function settle(fixture: { detectChanges: () => void }) {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  fixture.detectChanges();
}

async function render(media: Media, detector: Detector) {
  await TestBed.configureTestingModule({
    imports: [Host],
    providers: [
      { provide: CODE_SCANNER_MEDIA, useValue: media },
      { provide: CODE_SCANNER_DETECTOR, useValue: detector },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const status = () =>
    host.querySelector('.ui-code-scanner__status')?.textContent?.trim();
  const state = () =>
    host.querySelector('.ui-code-scanner')?.getAttribute('data-state');
  return { fixture, host, status, state };
}

/**
 * A stream of one track, as the engine hands it over: it can be stopped,
 * and it can END on its own — `end()` fires what the engine fires when the
 * camera is unplugged or the permission is taken back.
 */
const fakeStream = () => {
  const stops: number[] = [];
  const ended = new Set<() => void>();
  const stream = {
    getTracks: () => [
      {
        stop: () => stops.push(1),
        addEventListener: (type: string, listener: () => void) => {
          if (type === 'ended') ended.add(listener);
        },
        removeEventListener: (type: string, listener: () => void) => {
          if (type === 'ended') ended.delete(listener);
        },
      },
    ],
  } as unknown as MediaStream;
  const end = () => [...ended].forEach((listener) => listener());
  return { stream, stops, end, listening: () => ended.size };
};

describe('UiCodeScanner', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('says the device cannot scan when the engine has no detector, and asks for no camera', async () => {
    let asked = 0;
    const { fixture, status, state } = await render(async () => {
      asked += 1;
      return fakeStream().stream;
    }, null);
    await settle(fixture);
    expect(state()).toBe('unsupported');
    expect(status()).toBe('Това устройство не сканира.');
    expect(asked).toBe(0);
    expect(fixture.componentInstance.states).toEqual(['unsupported']);
  });

  it('says why when the camera is refused — by the person or by the page’s policy', async () => {
    for (const name of ['NotAllowedError', 'SecurityError']) {
      TestBed.resetTestingModule();
      const { fixture, status, state } = await render(
        async () => {
          throw Object.assign(new Error('no'), { name });
        },
        () => ({ detect: async () => [] }),
      );
      await settle(fixture);
      expect(state()).toBe('denied');
      expect(status()).toBe('Няма достъп до камерата.');
      expect(fixture.componentInstance.states).toEqual(['denied']);
    }
  });

  it('never blames a refusal for a camera that is missing, busy or not there to ask', async () => {
    // Nobody said no: «access refused» would send the person to a setting
    // that is not the trouble. The closest of the five states is the one
    // that says the device cannot scan.
    const failures = [
      Object.assign(new Error('no camera'), { name: 'NotFoundError' }),
      Object.assign(new Error('in use'), { name: 'NotReadableError' }),
      new TypeError(
        "Cannot read properties of undefined (reading 'getUserMedia')",
      ),
    ];
    for (const failure of failures) {
      TestBed.resetTestingModule();
      const { fixture, status, state } = await render(
        async () => {
          throw failure;
        },
        () => ({ detect: async () => [] }),
      );
      await settle(fixture);
      expect(state()).toBe('unsupported');
      expect(status()).toBe('Това устройство не сканира.');
    }
  });

  it('hides the viewfinder’s video from a reader: the status line under it is its words', async () => {
    const { fixture, host } = await render(
      async () => fakeStream().stream,
      () => ({ detect: async () => [] }),
    );
    await settle(fixture);
    expect(host.querySelector('video')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    const status = host.querySelector('.ui-code-scanner__status');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.closest('[aria-hidden]')).toBeNull();
  });

  it('ends the scan when the camera goes away under it: no frozen frame is read, and it says so', async () => {
    const { stream, stops, end, listening } = fakeStream();
    let reads = 0;
    const { fixture, host, state, status } = await render(
      async () => stream,
      () => ({
        detect: async () => {
          reads += 1;
          return [];
        },
      }),
    );
    await settle(fixture);
    expect(state()).toBe('scanning');
    await vi.advanceTimersByTimeAsync(50);
    expect(reads).toBe(1);
    // The cable is pulled, or the permission taken back in the browser's bar.
    end();
    fixture.detectChanges();
    expect(state()).toBe('unsupported');
    expect(status()).toBe('Това устройство не сканира.');
    expect(fixture.componentInstance.states).toEqual([
      'scanning',
      'unsupported',
    ]);
    // The camera is let go, the last frame taken down, nothing listened to.
    expect(stops).toEqual([1]);
    expect(host.querySelector('video')?.srcObject).toBeNull();
    expect(listening()).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(reads).toBe(1);
    expect(fixture.componentInstance.codes).toEqual([]);
  });

  it('drops a code read from a frame that was in flight when the camera went', async () => {
    const { stream, end } = fakeStream();
    let answer: (codes: readonly CodeDetection[]) => void = () => undefined;
    const { fixture, state } = await render(
      async () => stream,
      () => ({
        detect: () =>
          new Promise<readonly CodeDetection[]>((resolve) => {
            answer = resolve;
          }),
      }),
    );
    await settle(fixture);
    // The frame is being read when the camera goes; its answer comes late.
    await vi.advanceTimersByTimeAsync(50);
    end();
    answer([{ rawValue: 'late' }]);
    await settle(fixture);
    expect(state()).toBe('unsupported');
    expect(fixture.componentInstance.codes).toEqual([]);
    expect(fixture.componentInstance.states).toEqual([
      'scanning',
      'unsupported',
    ]);
  });

  it('reads the first code the camera shows, once, and lets the camera go', async () => {
    const { stream, stops } = fakeStream();
    let reads = 0;
    const { fixture, state } = await render(
      async () => stream,
      () => ({
        detect: async () => {
          reads += 1;
          return reads < 2
            ? []
            : [{ rawValue: ' gift2025 ' }, { rawValue: 'X' }];
        },
      }),
    );
    await settle(fixture);
    expect(state()).toBe('scanning');
    // The first frame shows nothing; the second shows the code.
    await vi.advanceTimersByTimeAsync(50);
    expect(fixture.componentInstance.codes).toEqual([]);
    await vi.advanceTimersByTimeAsync(50);
    fixture.detectChanges();
    expect(fixture.componentInstance.codes).toEqual(['gift2025']);
    expect(state()).toBe('done');
    expect(stops).toEqual([1]);
    // Nothing more is read once it is done.
    await vi.advanceTimersByTimeAsync(200);
    expect(reads).toBe(2);
    expect(fixture.componentInstance.codes).toEqual(['gift2025']);
  });
});
