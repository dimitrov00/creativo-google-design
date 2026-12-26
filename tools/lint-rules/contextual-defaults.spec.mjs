import { RuleTester } from 'eslint';
import templateParser from '@angular-eslint/template-parser';
import { readFileSync } from 'node:fs';
import { contextualDefaults } from './contextual-defaults.mjs';
import { VALUE_FIELD_STYLE_UNSET } from './ui-contexts.mjs';

const tester = new RuleTester({
  languageOptions: { parser: templateParser },
});

/*
 * The table these cases lean on (button.context.ts, § 5.1): a section
 * header's action is plain, accent, small; a list row's accessory bordered,
 * neutral, small; a bar's button bordered, neutral, regular, its primary
 * action filled and accent; a floating bar's every button large. And the
 * label's (label.context.ts, § 5.2): a bar's label shows its glyph alone,
 * an alert's its title alone, every other place both.
 */
tester.run('creativo/contextual-defaults', contextualDefaults, {
  valid: [
    {
      code: '<ui-toolbar [uiPlacement]="where()"><button uiButton uiPrimaryAction>Save</button></ui-toolbar>',
    },
    {
      code: '<ui-toolbar uiPlacement="bottom" [uiToolbarBackground]="background()"><button uiButton>Back</button></ui-toolbar>',
    },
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
      code: '<ui-toolbar uiPlacement="bottom"><button uiButton [uiPrimaryAction]="last()" uiButtonStyle="borderedProminent">Напред</button></ui-toolbar>',
    },
    // A bound placement puts the toolbar on top or at the bottom; a style
    // neither gives stays.
    {
      code: '<ui-toolbar [uiPlacement]="where()" uiToolbarBackground="solid"><button uiButton uiButtonStyle="plain">Готово</button></ui-toolbar>',
    },
    // A stacked action bar lays its items in a column, which shares no
    // row and so no rung: the quiet way out under the primary is small on
    // purpose (the Setup-Assistant anatomy, owner 2026-07-27), written
    // statically or as a literal binding.
    {
      code: '<ui-toolbar uiPlacement="bottom" uiStacked><button uiButton uiPrimaryAction>Продължи</button><button uiButton uiButtonStyle="plain" uiControlSize="small">Не сега</button></ui-toolbar>',
    },
    {
      code: '<ui-toolbar uiPlacement="bottom" [uiStacked]="true"><a uiButton uiPrimaryAction href="/a">Часове</a><a uiButton uiButtonStyle="plain" uiControlSize="small" href="/">Готово</a></ui-toolbar>',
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
    // A row that is the action is the row form (§ 5.1), and a button in a
    // row is its accessory: neither is a button standing in the list.
    {
      code: '<ui-list-group><button uiListRow type="button">Добави услуга</button><ui-list-row><button uiButton uiTrailing>Още</button></ui-list-row></ui-list-group>',
    },
    // A button in a menu's surface (a calendar's month arrows) is drawn.
    {
      code: '<ui-menu><button uiButton uiButtonStyle="plain">Следващ</button></ui-menu>',
    },
    // Phase 6 (§§ 5.4–5.7): an input that differs from the place's look
    // stays — a picker in a row hanging its menu from the leading edge.
    {
      code: '<ui-list-row><ui-choice-menu uiTrailing uiAlignment="leading" [uiOptions]="options()" /></ui-list-row>',
    },
    // A field this template does not place: never judged.
    {
      code: '<ui-search-field uiControlSize="large" uiFill />',
    },
    // A value field's words alone are the opt-out from its own capsule
    // (R18): `plain` differs from every place, so it stays.
    {
      code: '<ui-list-row><ui-unit-field uiTrailing uiValueFieldStyle="plain" uiUnit="мин" /></ui-list-row>',
    },
    {
      code: '<ui-card><ui-time-field uiValueFieldStyle="plain" uiLabel="Начало" /></ui-card>',
    },
    // A bound style is resolved at run time.
    {
      code: '<ui-list-row><ui-time-field uiTrailing [uiValueFieldStyle]="style()" /></ui-list-row>',
    },
    // A field this template does not place keeps `plain` and a bound style
    // as anywhere, and a size: its rung is its place's, which is unknown.
    {
      code: '<ui-unit-field uiValueFieldStyle="plain" uiUnit="мин" />',
    },
    {
      code: '<div class="slot"><ui-time-field [uiValueFieldStyle]="style()" uiControlSize="small" /></div>',
    },
    // A switch in a row and a picker in a top bar are drawn there.
    {
      code: '<ui-list-row>Напомняния<button uiSwitch uiTrailing aria-label="Напомняния"></button></ui-list-row>',
    },
    {
      code: '<ui-toolbar><ui-segmented-control [uiSegments]="views" /></ui-toolbar>',
    },
    // A menu's trigger stands where the menu stands, not in it.
    {
      code: '<ui-list-row><ui-menu><button uiSwitch uiMenuTrigger aria-label="Още"></button></ui-menu></ui-list-row>',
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
    // A progress view whose size differs from its place's: SwiftUI's
    // ProgressView keeps its size in a row, so a small one is a choice.
    {
      code: '<ui-list-row><ui-progress-view uiControlSize="small" /></ui-list-row>',
    },
    // A label asking for what its place does not give: the glyph alone in a
    // floating bar, both in a top bar.
    {
      code: '<ui-toolbar uiPlacement="bottom"><button uiButton><ui-label uiIcon="action.add" uiLabelStyle="iconOnly">Добави</ui-label></button></ui-toolbar>',
    },
    {
      code: '<ui-toolbar><button uiButton><ui-label uiIcon="action.add" uiLabelStyle="titleAndIcon">Добави</ui-label></button></ui-toolbar>',
    },
    // A label this template does not place stands wherever its host is
    // written; a bound style is resolved at run time.
    {
      code: '<button uiButton><ui-label uiIcon="action.add" uiLabelStyle="iconOnly">Добави</ui-label></button>',
    },
    {
      code: '<ui-toolbar><button uiButton><ui-label uiIcon="action.add" [uiLabelStyle]="style()">Добави</ui-label></button></ui-toolbar>',
    },
    // A toolbar a binding puts on top or not: the glyph alone either way is
    // what the bar gives, but a label style set around the label may say
    // otherwise, so the label keeps what it wrote.
    {
      code: '<ui-toolbar><div uiLabelStyle="titleOnly"><button uiButton><ui-label uiIcon="action.add" uiLabelStyle="iconOnly">Добави</ui-label></button></div></ui-toolbar>',
    },
    // A photograph the template cannot see: `uiBackdrop="media"` is how the
    // author says so (a photo overlay, a lightbox's close).
    {
      code: '<button uiButton uiButtonStyle="glass" uiBackdrop="media">Затвори</button>',
    },
    {
      code: '<div class="hero"><span uiBadge uiBackdrop="media">Ново</span></div>',
    },
    // A bound backdrop may be either.
    {
      code: "<span uiPassBadge uiBadge [uiBackdrop]=\"onMedia() ? 'media' : 'surface'\">Злато</span>",
    },
    // A button, a chip and an avatar group give what they hold their size,
    // which this model cannot know: a face inside keeps the size it wrote.
    {
      code: '<ui-list-row><button uiButton><ui-avatar uiControlSize="regular" uiName="Ана" /></button></ui-list-row>',
    },
    {
      code: '<button uiChip><ui-avatar uiControlSize="small" uiName="Ана" />Ана</button>',
    },
    {
      code: '<ui-list-row><ui-avatar-group><ui-avatar uiControlSize="regular" uiName="Ана" /></ui-avatar-group></ui-list-row>',
    },
    // A notice gives its action the accent (owner ruling R11): a neutral
    // action differs from it on purpose, and stays.
    {
      code: '<ui-notice><button uiButton uiNoticeActions uiTint="neutral">Опитай пак</button></ui-notice>',
    },
  ],
  invalid: [
    // A control in a bar's row stands on the bar's rung, as tall as its
    // neighbours (2026-12-17): a size off it is reported, never fixed —
    // deleting it changes what is drawn. A segmented control takes the
    // bar's buttons' rung (R4 revised).
    {
      code: '<ui-toolbar><ui-segmented-control uiControlSize="small" [uiSegments]="views" /></ui-toolbar>',
      errors: [
        {
          messageId: 'offRung',
          data: {
            value: 'small',
            rung: 'regular',
            context: 'topBar',
            element: 'ui-segmented-control',
            section: '5.6',
          },
        },
      ],
    },
    // On top or at the bottom, a bar's buttons stand at the regular rung.
    {
      code: '<ui-toolbar [uiPlacement]="where()" uiToolbarBackground="solid"><button uiButton uiPrimaryAction uiControlSize="large">Готово</button></ui-toolbar>',
      errors: [
        {
          messageId: 'offRung',
          data: {
            value: 'large',
            rung: 'regular',
            context: 'topBar',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A floating bar's row stands at the large rung.
    {
      code: '<ui-toolbar uiPlacement="bottom"><button uiButton uiPrimaryAction>Запази</button><button uiButton uiButtonStyle="plain" uiControlSize="small">Отказ</button></ui-toolbar>',
      errors: [
        {
          messageId: 'offRung',
          data: {
            value: 'small',
            rung: 'large',
            context: 'floatingBar',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A binding the template cannot read may lay the bar out as a row.
    {
      code: '<ui-toolbar uiPlacement="bottom" [uiStacked]="stack()"><button uiButton uiButtonStyle="plain" uiControlSize="small">Не сега</button></ui-toolbar>',
      errors: [
        {
          messageId: 'offRung',
          data: {
            value: 'small',
            rung: 'large',
            context: 'floatingBar',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A chip in a bar is a bar control too.
    {
      code: '<ui-toolbar><button uiChip uiControlSize="small">Днес</button></ui-toolbar>',
      errors: [
        {
          messageId: 'offRung',
          data: {
            value: 'small',
            rung: 'regular',
            context: 'topBar',
            element: 'uiChip',
            section: '5.5',
          },
        },
      ],
    },
    // A media slot gives what stands in it the media behind it.
    {
      code: '<span uiPassBadge uiBadge uiBackdrop="media" uiIcon="loyalty.tier">Злато</span>',
      output: '<span uiPassBadge uiBadge uiIcon="loyalty.tier">Злато</span>',
      errors: [
        {
          messageId: 'redundantBackdrop',
          data: { where: 'the [uiPassBadge] slot' },
        },
      ],
    },
    {
      code: '<ui-sheet-headline><span uiHeadlinePlate uiBadge uiBackdrop="media">Злато</span></ui-sheet-headline>',
      output:
        '<ui-sheet-headline><span uiHeadlinePlate uiBadge>Злато</span></ui-sheet-headline>',
      errors: [
        {
          messageId: 'redundantBackdrop',
          data: { where: 'the [uiHeadlinePlate] slot' },
        },
      ],
    },
    {
      code: '<ui-occasion-band uiTitle="Имен ден"><span uiOccasionDetail uiBadge uiBackdrop="media">Георгьовден</span></ui-occasion-band>',
      output:
        '<ui-occasion-band uiTitle="Имен ден"><span uiOccasionDetail uiBadge>Георгьовден</span></ui-occasion-band>',
      errors: [
        {
          messageId: 'redundantBackdrop',
          data: { where: 'the [uiOccasionDetail] slot' },
        },
      ],
    },
    // So does a media card, to everything inside it.
    {
      code: '<ui-media-card><span uiBadge uiBackdrop="media">Ново</span></ui-media-card>',
      output: '<ui-media-card><span uiBadge>Ново</span></ui-media-card>',
      errors: [
        {
          messageId: 'redundantBackdrop',
          data: { where: 'its container gives it' },
        },
      ],
    },
    // A uiButton that is a row of a list group, directly or through a
    // wrapper, or of a form: the row form is what stands there (§ 5.1).
    {
      code: '<ui-list-group><button uiButton>Добави услуга</button></ui-list-group>',
      output: null,
      errors: [
        {
          messageId: 'notDrawnHere',
          data: {
            element: 'button',
            section: '5.1',
            context: 'list',
            instead: 'a row that is the action, `button[uiListRow]`',
          },
        },
      ],
    },
    {
      code: '<ui-list-group><li><a uiButton href="/book">Запази час</a></li></ui-list-group>',
      output: null,
      errors: [
        {
          messageId: 'notDrawnHere',
          data: {
            element: 'button',
            section: '5.1',
            context: 'list',
            instead: 'a row that is the action, `button[uiListRow]`',
          },
        },
      ],
    },
    {
      code: '<form uiForm><button uiButton type="submit">Запази</button></form>',
      output: null,
      errors: [
        {
          messageId: 'notDrawnHere',
          data: {
            element: 'button',
            section: '5.1',
            context: 'form',
            instead: 'a row that is the action, `button[uiListRow]`',
          },
        },
      ],
    },
    // A bar's label shows its glyph alone by itself.
    {
      code: '<ui-toolbar><button uiButton><ui-label uiIcon="nav.back" uiLabelStyle="iconOnly">Назад</ui-label></button></ui-toolbar>',
      output:
        '<ui-toolbar><button uiButton><ui-label uiIcon="nav.back">Назад</ui-label></button></ui-toolbar>',
      errors: [
        {
          messageId: 'redundantLabel',
          data: { value: 'iconOnly', contexts: 'topBar' },
        },
      ],
    },
    // Both placements a bound toolbar can take show the glyph alone; a
    // sheet's leading slot is a bar too.
    {
      code: '<ui-toolbar [uiPlacement]="where()" uiToolbarBackground="solid"><button uiButton><ui-label uiIcon="sheet.close" uiLabelStyle="iconOnly">Затвори</ui-label></button></ui-toolbar>',
      output:
        '<ui-toolbar [uiPlacement]="where()" uiToolbarBackground="solid"><button uiButton><ui-label uiIcon="sheet.close">Затвори</ui-label></button></ui-toolbar>',
      errors: [
        {
          messageId: 'redundantLabel',
          data: { value: 'iconOnly', contexts: 'topBar, bottomBar' },
        },
      ],
    },
    {
      code: '<ui-modal-sheet><button uiButton sheet-leading><ui-label uiIcon="nav.back" uiLabelStyle="iconOnly">Назад</ui-label></button></ui-modal-sheet>',
      output:
        '<ui-modal-sheet><button uiButton sheet-leading><ui-label uiIcon="nav.back">Назад</ui-label></button></ui-modal-sheet>',
      errors: [
        {
          messageId: 'redundantLabel',
          data: { value: 'iconOnly', contexts: 'topBar' },
        },
      ],
    },
    // A list row's label shows both; `automatic` is the default itself.
    {
      code: '<ui-list-row><button uiButton><ui-label uiIcon="action.add" uiLabelStyle="titleAndIcon">Добави</ui-label></button></ui-list-row>',
      output:
        '<ui-list-row><button uiButton><ui-label uiIcon="action.add">Добави</ui-label></button></ui-list-row>',
      errors: [
        {
          messageId: 'redundantLabel',
          data: { value: 'titleAndIcon', contexts: 'listRow' },
        },
      ],
    },
    {
      code: '<ui-card><ui-label uiIcon="action.add" uiLabelStyle="automatic">Добави</ui-label></ui-card>',
      output:
        '<ui-card><ui-label uiIcon="action.add">Добави</ui-label></ui-card>',
      errors: [
        {
          messageId: 'redundantLabel',
          data: { value: 'automatic', contexts: 'card' },
        },
      ],
    },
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
      code: '<ui-toolbar uiPlacement="bottom"><button uiButton [uiPrimaryAction]="last()" uiButtonStyle="borderedProminent" uiTint="accent">Напред</button></ui-toolbar>',
      output:
        '<ui-toolbar uiPlacement="bottom"><button uiButton [uiPrimaryAction]="last()" uiButtonStyle="borderedProminent">Напред</button></ui-toolbar>',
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
      code: '<ui-toolbar uiPlacement="bottom"><button uiButton uiRole="confirm" uiControlSize="large">Запази</button></ui-toolbar>',
      output:
        '<ui-toolbar uiPlacement="bottom"><button uiButton uiRole="confirm">Запази</button></ui-toolbar>',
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
      code: '<ui-toolbar [uiPlacement]="where()" uiToolbarBackground="solid"><button uiButton uiControlSize="regular">Още</button></ui-toolbar>',
      output:
        '<ui-toolbar [uiPlacement]="where()" uiToolbarBackground="solid"><button uiButton>Още</button></ui-toolbar>',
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
    // Phase 6: the floating bar's search, written out by hand, takes it all
    // from where it stands.
    {
      code: '<ui-toolbar uiPlacement="bottom"><ui-search-field uiControlSize="large" uiFill uiPlaceholder="Търси" /></ui-toolbar>',
      output:
        '<ui-toolbar uiPlacement="bottom"><ui-search-field uiPlaceholder="Търси" /></ui-toolbar>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'large',
            element: 'ui-search-field',
            section: '5.4',
            contexts: 'floatingBar',
          },
        },
        {
          messageId: 'redundant',
          data: {
            input: 'uiFill',
            value: '',
            element: 'ui-search-field',
            section: '5.4',
            contexts: 'floatingBar',
          },
        },
      ],
    },
    // A row's picker hangs its menu from the trailing edge; a row's date
    // pill is small and trailing; a top bar's segmented control regular.
    {
      code: '<ui-list-row><ui-choice-menu uiTrailing uiAlignment="trailing" [uiOptions]="options()" /></ui-list-row>',
      output:
        '<ui-list-row><ui-choice-menu uiTrailing [uiOptions]="options()" /></ui-list-row>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiAlignment',
            value: 'trailing',
            element: 'ui-choice-menu',
            section: '5.6',
            contexts: 'listRow',
          },
        },
      ],
    },
    {
      code: '<ui-list-row><ui-date-pill uiTrailing uiControlSize="small" uiAlignment="trailing" [uiSelected]="day()" /></ui-list-row>',
      output:
        '<ui-list-row><ui-date-pill uiTrailing [uiSelected]="day()" /></ui-list-row>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'small',
            element: 'ui-date-pill',
            section: '5.6',
            contexts: 'listRow',
          },
        },
        {
          messageId: 'redundant',
          data: {
            input: 'uiAlignment',
            value: 'trailing',
            element: 'ui-date-pill',
            section: '5.6',
            contexts: 'listRow',
          },
        },
      ],
    },
    // A bar gives a segmented control the bar's rung, as tall as its
    // buttons (owner ruling R4, revised 2026-12-17; ≙ a segmented Picker in
    // an iOS 26 ToolbarItem).
    {
      code: '<ui-toolbar><ui-segmented-control uiControlSize="regular" [uiSegments]="views" /></ui-toolbar>',
      output:
        '<ui-toolbar><ui-segmented-control [uiSegments]="views" /></ui-toolbar>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'regular',
            element: 'ui-segmented-control',
            section: '5.6',
            contexts: 'topBar',
          },
        },
      ],
    },
    // A value field draws its capsule wherever it stands (R18, ≙ a compact
    // DatePicker's), so `bordered` restates it in every place.
    {
      code: '<ui-list-row><ui-time-field uiTrailing uiValueFieldStyle="bordered" uiLabel="Начало" /></ui-list-row>',
      output:
        '<ui-list-row><ui-time-field uiTrailing uiLabel="Начало" /></ui-list-row>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiValueFieldStyle',
            value: 'bordered',
            element: 'ui-time-field',
            section: '5.4',
            contexts: 'listRow',
          },
        },
      ],
    },
    {
      code: '<ui-card><ui-unit-field uiValueFieldStyle="bordered" uiUnit="дни" /></ui-card>',
      output: '<ui-card><ui-unit-field uiUnit="дни" /></ui-card>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiValueFieldStyle',
            value: 'bordered',
            element: 'ui-unit-field',
            section: '5.4',
            contexts: 'card',
          },
        },
      ],
    },
    // …and wherever the template does not say where the field stands: the
    // capsule is no place's, so `bordered` restates it there too.
    {
      code: '<ui-time-field uiValueFieldStyle="bordered" uiLabel="Начало" />',
      output: '<ui-time-field uiLabel="Начало" />',
      errors: [
        {
          messageId: 'redundantEverywhere',
          data: {
            input: 'uiValueFieldStyle',
            value: 'bordered',
            element: 'ui-time-field',
            section: '5.4',
          },
        },
      ],
    },
    {
      code: '<div class="slot"><ui-unit-field uiControlSize="small" uiValueFieldStyle="bordered" uiUnit="дни" /></div>',
      output:
        '<div class="slot"><ui-unit-field uiControlSize="small" uiUnit="дни" /></div>',
      errors: [
        {
          messageId: 'redundantEverywhere',
          data: {
            input: 'uiValueFieldStyle',
            value: 'bordered',
            element: 'ui-unit-field',
            section: '5.4',
          },
        },
      ],
    },
    // The row's rung and the capsule both restate it: one fix deletes both.
    {
      code: '<ui-list-row><ui-unit-field uiTrailing uiControlSize="small" uiValueFieldStyle="bordered" uiUnit="мин" /></ui-list-row>',
      output:
        '<ui-list-row><ui-unit-field uiTrailing uiUnit="мин" /></ui-list-row>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'small',
            element: 'ui-unit-field',
            section: '5.4',
            contexts: 'listRow',
          },
        },
        {
          messageId: 'redundant',
          data: {
            input: 'uiValueFieldStyle',
            value: 'bordered',
            element: 'ui-unit-field',
            section: '5.4',
            contexts: 'listRow',
          },
        },
      ],
    },
    // A field's own size is its input, not a size set around it.
    {
      code: '<ui-list-row><ui-unit-field uiTrailing uiControlSize="small" uiUnit="мин" /></ui-list-row>',
      output:
        '<ui-list-row><ui-unit-field uiTrailing uiUnit="мин" /></ui-list-row>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'small',
            element: 'ui-unit-field',
            section: '5.4',
            contexts: 'listRow',
          },
        },
      ],
    },
    // A switch in a menu is a checkmark item; a picker its options; and a
    // tab bar holds destinations only. Reported, never fixed.
    {
      code: '<ui-menu><button uiSwitch aria-label="Напомняния"></button></ui-menu>',
      output: null,
      errors: [
        {
          messageId: 'notDrawnHere',
          data: {
            element: 'uiSwitch',
            section: '5.5',
            context: 'menu',
            instead: '`uiMenuItem [uiChecked]`',
          },
        },
      ],
    },
    {
      code: '<ui-menu><ui-segmented-control [uiSegments]="views" /></ui-menu>',
      output: null,
      errors: [
        {
          messageId: 'notDrawnHere',
          data: {
            element: 'ui-segmented-control',
            section: '5.6',
            context: 'menu',
            instead: 'its options as `uiMenuItem [uiSelected]`',
          },
        },
      ],
    },
    {
      code: '<nav uiTabBar><ui-choice-menu [uiOptions]="options()" /></nav>',
      output: null,
      errors: [
        {
          messageId: 'notDrawnHere',
          data: {
            element: 'ui-choice-menu',
            section: '5.6',
            context: 'tabBar',
            instead: 'a destination, `uiTab`',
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
            contexts: 'content',
            element: 'button',
            section: '5.1',
          },
        },
      ],
    },
    // A notice's action is the accent's bordered button (owner ruling R11):
    // the accent written out restates it.
    {
      code: '<ui-notice><button uiButton uiNoticeActions uiTint="accent">Опитай пак</button></ui-notice>',
      output:
        '<ui-notice><button uiButton uiNoticeActions>Опитай пак</button></ui-notice>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiTint',
            value: 'accent',
            contexts: 'content',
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
    // A row's progress view is regular already (§ 5.11).
    {
      code: '<ui-list-row><ui-progress-view uiControlSize="regular" /></ui-list-row>',
      output: '<ui-list-row><ui-progress-view /></ui-list-row>',
      errors: [
        {
          messageId: 'redundant',
          data: {
            input: 'uiControlSize',
            value: 'regular',
            contexts: 'listRow',
            element: 'progress view',
            section: '5.11',
          },
        },
      ],
    },
  ],
});

// The lint's unset value-field style is the elements' own default: a field
// that changed its default without the table would let the rule delete a
// look the template meant.
describe('the value fields’ unset style', () => {
  for (const [family, field] of [
    ['text-fields', 'unit-field'],
    ['pickers', 'time-field'],
  ]) {
    it(`is ui-${field}'s own default`, () => {
      const source = readFileSync(
        new URL(
          `../../libs/ui/components/selection-and-input/${family}/${field}/${field}.ts`,
          import.meta.url,
        ),
        'utf8',
      );
      const declared = source.match(
        /uiValueFieldStyle = input<UiValueFieldStyle>\('(\w+)'\)/,
      );
      expect(declared?.[1]).toBe(VALUE_FIELD_STYLE_UNSET);
    });
  }
});
