import { UI_CONTEXTS, UI_DEFAULT_ENVIRONMENT } from '@creativo/ui/environment';
import {
  UI_CONTROL_BACKDROP_FROSTED,
  uiControlBackdrop,
} from './control-backdrop';

describe('uiControlBackdrop', () => {
  const at = (context: (typeof UI_CONTEXTS)[number]) =>
    uiControlBackdrop({ ...UI_DEFAULT_ENVIRONMENT, context });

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
