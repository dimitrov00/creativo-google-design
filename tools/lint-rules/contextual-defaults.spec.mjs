import { RuleTester } from 'eslint';
import templateParser from '@angular-eslint/template-parser';
import { contextualDefaults } from './contextual-defaults.mjs';

const tester = new RuleTester({
  languageOptions: { parser: templateParser },
});

/*
 * The table these cases lean on (button.context.ts, § 5.1): a section
 * header's action is plain, accent, small; a list row's accessory bordered,
 * neutral, small; a bar's button bordered, neutral, regular, its primary
 * action filled and accent; a floating bar's every button large.
 */
tester.run('creativo/contextual-defaults', contextualDefaults, {
  valid: [
    // Nothing written: nothing to delete.
    {
      code: '<ui-section-header><h3 uiTitle>Посещения</h3><button uiButton uiSectionAction>Всички</button></ui-section-header>',
    },
    // An input that differs from the place's look is the caller's call.
    {
      code: '<ui-section-header><button uiButton uiButtonStyle="bordered">Още</button></ui-section-header>',
    },
    // A named style keeps the accent (the tint goes with the style): a bar
    // button written `bordered` alone is an accent chip, not the bar's
    // neutral one, so the style must stay.
    {
      code: '<ui-toolbar><button uiButton uiButtonStyle="bordered">Филтри</button></ui-toolbar>',
    },
    // A button this template does not place stands wherever its
    // component's host is written: never judged here.
    {
      code: '<button uiButton uiButtonStyle="borderedProminent" uiControlSize="regular">Запази</button>',
    },
    {
      code: '<div class="row"><button uiButton uiButtonStyle="borderedProminent">Запази</button></div>',
    },
    // A bound input is resolved at run time.
    {
      code: '<ui-section-header><button uiButton [uiButtonStyle]="style()" uiControlSize="small">Още</button></ui-section-header>',
    },
    // A bound primary action may be either: the bar's chip or its primary,
    // so the filled style stays (its accent goes: see invalid).
    {
      code: '<ui-page-action-bar><button uiButton [uiPrimaryAction]="last()" uiButtonStyle="borderedProminent">Напред</button></ui-page-action-bar>',
    },
    // A bound placement puts the toolbar on top or at the bottom; a size
    // neither gives stays.
    {
      code: '<ui-toolbar [uiPlacement]="where()"><button uiButton uiPrimaryAction uiControlSize="large">Готово</button></ui-toolbar>',
    },
    // A style modifier around the button: the template cannot say whether
    // it reaches it, so the button keeps what it wrote.
    {
      code: '<ui-card><div uiButtonStyle="plain"><button uiButton uiButtonStyle="borderedProminent">Запази</button></div></ui-card>',
    },
    // Not a button.
    {
      code: '<ui-list-row><span uiChip uiControlSize="small">Нов</span></ui-list-row>',
    },
    // A badge whose tone differs from its place's (a card's is neutral).
    {
      code: '<ui-card><span uiBadge uiTone="accent">Ново</span></ui-card>',
    },
    // A prominence set around it: the badge keeps what it wrote.
    {
      code: '<ui-list-group uiBadgeProminence="decreased"><ui-list-row><span uiBadge uiProminence="standard">3</span></ui-list-row></ui-list-group>',
    },
    // An avatar's display size is never the place's: it stays.
    {
      code: '<ui-card><ui-avatar uiDisplaySize="extraLarge" uiName="Ана" /></ui-card>',
    },
    // A heading's trio is the page's: a module heading on a page stays.
    {
      code: '<ui-card><ui-section-header uiHeaderProminence="increased"><h3 uiTitle>Снимки</h3></ui-section-header></ui-card>',
    },
    // A progress view whose size differs from its place's.
    {
      code: '<ui-list-row><ui-progress-view uiControlSize="regular" /></ui-list-row>',
    },
  ],
  invalid: [
    // The section header's action, written out in full: all three go.
    {
      code: '<ui-section-header><h3 uiTitle>Посещения</h3><button uiButton uiSectionAction uiButtonStyle="plain" uiControlSize="small" uiTint="accent">Всички</button></ui-section-header>',
      output:
        '<ui-section-header><h3 uiTitle>Посещения</h3><button uiButton uiSectionAction>Всички</button></ui-section-header>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiButtonStyle',
            value: 'plain',
            contexts: 'sectionHeader',
            element: 'button',
            section: '5.1',
          },
        },
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'small',
            contexts: 'sectionHeader',
            element: 'button',
            section: '5.1',
          },
        },
        {
          messageId: 'redundant',
          data: {
            input: 'uiTint',
            value: 'accent',
            contexts: 'sectionHeader',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A style and the tint the place brings with it go only together.
    {
      code: `<ui-list-row>
  <button
    uiButton
    uiButtonStyle="bordered"
    uiTint="neutral"
    uiControlSize="small"
  >
    Промени
  </button>
</ui-list-row>`,
      output: `<ui-list-row>
  <button
    uiButton
  >
    Промени
  </button>
</ui-list-row>`,
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiButtonStyle',
            value: 'bordered',
            contexts: 'listRow',
            element: 'button',
            section: '5.1',
          },
        },
        {
          messageId: 'redundant',
          data: {
            input: 'uiTint',
            value: 'neutral',
            contexts: 'listRow',
            element: 'button',
            section: '5.1',
          },
        },
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'small',
            contexts: 'listRow',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A style the caller names keeps the accent, so the accent written out
    // goes — and the style stays while the primary is bound.
    {
      code: '<ui-page-action-bar><button uiButton [uiPrimaryAction]="last()" uiButtonStyle="borderedProminent" uiTint="accent">Напред</button></ui-page-action-bar>',
      output:
        '<ui-page-action-bar><button uiButton [uiPrimaryAction]="last()" uiButtonStyle="borderedProminent">Напред</button></ui-page-action-bar>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiTint',
            value: 'accent',
            contexts: 'floatingBar',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A floating bar's primary: filled, accent, large — `uiRole="confirm"`
    // marks it as `uiPrimaryAction` does. Only the size is written here.
    {
      code: '<ui-page-action-bar><button uiButton uiRole="confirm" uiControlSize="large">Запази</button></ui-page-action-bar>',
      output:
        '<ui-page-action-bar><button uiButton uiRole="confirm">Запази</button></ui-page-action-bar>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'large',
            contexts: 'floatingBar',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // Both placements a bound toolbar can take agree on the size.
    {
      code: '<ui-toolbar [uiPlacement]="where()"><button uiButton uiControlSize="regular">Още</button></ui-toolbar>',
      output:
        '<ui-toolbar [uiPlacement]="where()"><button uiButton>Още</button></ui-toolbar>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'regular',
            contexts: 'topBar, bottomBar',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // `automatic` is the default itself.
    {
      code: '<ui-card><button uiButton uiButtonStyle="automatic">Отвори</button></ui-card>',
      output: '<ui-card><button uiButton>Отвори</button></ui-card>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiButtonStyle',
            value: 'automatic',
            contexts: 'card',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A slot marker places the button: a sheet's leading button is a bar's.
    {
      code: '<ui-modal-sheet><button uiButton sheet-leading uiControlSize="regular">Отказ</button></ui-modal-sheet>',
      output:
        '<ui-modal-sheet><button uiButton sheet-leading>Отказ</button></ui-modal-sheet>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'regular',
            contexts: 'topBar',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A control-flow block is transparent.
    {
      code: '<ui-notice>@if (failed()) {<button uiButton uiControlSize="regular">Опитай пак</button>}</ui-notice>',
      output:
        '<ui-notice>@if (failed()) {<button uiButton>Опитай пак</button>}</ui-notice>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'regular',
            contexts: 'notice',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A list row's count, written out: its accent is the row's (§ 5.3).
    {
      code: '<ui-list-row><span uiBadge uiTone="accent">3</span></ui-list-row>',
      output: '<ui-list-row><span uiBadge>3</span></ui-list-row>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiTone',
            value: 'accent',
            contexts: 'listRow',
            element: 'badge',
            section: '5.3',
          },
        },
      ],
    },
    // A sheet's body asks for the list label: `standard` goes (§ 5.9).
    {
      code: '<ui-modal-sheet><ui-section-header uiHeaderProminence="standard"><h3 uiTitle>2026</h3></ui-section-header></ui-modal-sheet>',
      output:
        '<ui-modal-sheet><ui-section-header><h3 uiTitle>2026</h3></ui-section-header></ui-modal-sheet>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiHeaderProminence',
            value: 'standard',
            contexts: 'content',
            element: 'section header',
            section: '5.9',
          },
        },
      ],
    },
    // A row's avatar is regular already (§ 5.10).
    {
      code: '<ui-list-row><ui-avatar uiControlSize="regular" uiName="Ана" /></ui-list-row>',
      output: '<ui-list-row><ui-avatar uiName="Ана" /></ui-list-row>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'regular',
            contexts: 'listRow',
            element: 'avatar',
            section: '5.10',
          },
        },
      ],
    },
    // A row's progress view is small already (§ 5.11).
    {
      code: '<ui-list-row><ui-progress-view uiControlSize="small" /></ui-list-row>',
      output: '<ui-list-row><ui-progress-view /></ui-list-row>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'small',
            contexts: 'listRow',
            element: 'progress view',
            section: '5.11',
          },
        },
      ],
    },
  ],
});
