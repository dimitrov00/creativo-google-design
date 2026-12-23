import type { WordPair } from './sample-words';
import { BASICS_WORDS } from './words/basics.words';
import { CARDS_WORDS } from './words/cards.words';
import { CLIENT_CARD_WORDS } from './words/client-card.words';
import { COMMON_WORDS } from './words/common.words';
import { PATTERNS_WORDS } from './words/patterns.words';
import { STANDING_WORDS } from './words/standing.words';
import { ACTIONS_WORDS } from './words/actions.words';
import { PRESENTATION_WORDS } from './words/presentation.words';
import { SELECTION_WORDS } from './words/selection.words';
import { STATUS_WORDS } from './words/status.words';
import { TEAM_WORDS } from './words/team.words';
import { REFERRAL_WORDS } from './words/referral.words';
import { FIGURES_WORDS } from './words/figures.words';
import { PICKERS_WORDS } from './words/pickers.words';
import { SHEETS_WORDS } from './words/sheets.words';
import { MEDIA_WORDS } from './words/media.words';
import { CAPTURE_WORDS } from './words/capture.words';
import { MODIFIERS_WORDS } from './words/modifiers.words';
import { NAVIGATION_WORDS } from './words/navigation.words';
import { CONTEXTS_WORDS } from './words/contexts.words';

/**
 * Every pair the samples use, the shared vocabulary first: a pair met
 * earlier is the one that holds, so a page cannot rename what the product
 * already calls something. Loaded as its own chunk (`SampleLanguage.start`).
 */
export const SAMPLE_WORD_PAIRS: readonly WordPair[] = [
  ...COMMON_WORDS,
  ...BASICS_WORDS,
  ...PATTERNS_WORDS,
  ...STANDING_WORDS,
  ...CARDS_WORDS,
  ...CLIENT_CARD_WORDS,
  ...TEAM_WORDS,
  ...REFERRAL_WORDS,
  ...PRESENTATION_WORDS,
  ...SELECTION_WORDS,
  ...ACTIONS_WORDS,
  ...STATUS_WORDS,
  ...FIGURES_WORDS,
  ...PICKERS_WORDS,
  ...SHEETS_WORDS,
  ...MEDIA_WORDS,
  ...CAPTURE_WORDS,
  ...MODIFIERS_WORDS,
  ...NAVIGATION_WORDS,
  ...CONTEXTS_WORDS,
];
