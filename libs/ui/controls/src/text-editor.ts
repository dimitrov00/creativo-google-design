/*
 * THE TEXT EDITOR, on its own entry
 * (`@creativo/ui/controls/text-editor`): only the screens where staff
 * write a description mount it, so it stays out of the controls barrel
 * every route loads — through the barrel its toolbar, link row and styles
 * rode into each of them. The editor library itself is a further chunk,
 * fetched when an editor is first drawn.
 */
export * from './lib/text-editor/text-editor';
export type {
  UiRichImageSource as UiTextEditorImageSource,
  UiRichImageUpload,
} from './lib/text-editor/text-editor.model';
