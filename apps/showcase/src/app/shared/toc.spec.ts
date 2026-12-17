import { keptInView } from './toc';

describe('keptInView', () => {
  const box = { top: 100, bottom: 700 };

  it('leaves a link further down, already in view, where it is', () => {
    expect(keptInView(box, { top: 300, bottom: 324 }, 600)).toBe(600);
    expect(keptInView(box, { top: 124, bottom: 148 }, 600)).toBe(600);
    expect(keptInView(box, { top: 652, bottom: 676 }, 600)).toBe(600);
  });

  it('brings the head back for a link the box shows from its head', () => {
    expect(keptInView(box, { top: 300, bottom: 324 }, 40)).toBe(0);
    expect(keptInView(box, { top: 200, bottom: 224 }, 0)).toBe(0);
  });

  it('brings a link under the box up, with its margin to spare', () => {
    expect(keptInView(box, { top: 760, bottom: 784 }, 40)).toBe(148);
  });

  it('brings a link above the box down by the least', () => {
    expect(keptInView(box, { top: 60, bottom: 84 }, 600)).toBe(536);
  });

  it('answers the same boxes the same way', () => {
    const link = { top: 760, bottom: 784 };
    expect(keptInView(box, link, 40)).toBe(keptInView(box, link, 40));
  });
});
