import {
  UI_CONTROL_BACKDROP_FROSTED,
  uiControlBackdrop,
} from './control-backdrop';
import { UI_CONTEXTS, UI_DEFAULT_ENVIRONMENT } from './environment';

describe('uiControlBackdrop', () => {
  const at = (context: (typeof UI_CONTEXTS)[number]) =>
    uiControlBackdrop({ ...UI_DEFAULT_ENVIRONMENT, context });

  it('is the thin tier of the material recipe', () => {
    expect(UI_CONTROL_BACKDROP_FROSTED).toBe(
      'blur(var(--sys-material-thin-blur)) saturate(var(--sys-material-saturation))',
    );
  });

  it('frosts the controls of a floating bar, which floats over the page', () => {
    expect(at('floatingBar')).toBe(UI_CONTROL_BACKDROP_FROSTED);
  });

  it('sets it back to none on a menu, which is glass already', () => {
    expect(at('menu')).toBe('none');
  });

  it('writes nothing anywhere else, so the value above passes through', () => {
    for (const context of UI_CONTEXTS) {
      if (context === 'floatingBar' || context === 'menu') continue;
      expect(at(context)).toBeNull();
    }
  });
});
