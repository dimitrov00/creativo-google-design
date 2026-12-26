import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { ProgramImageId } from '@creativo/domains/foundation/primitives';
import {
  UiTextEditor,
  type UiRichImageUpload,
} from '@creativo/ui/selection-and-input/text-editor';
import { SampleLanguage } from '@creativo/showcase/catalog/sample-language.service';
import {
  TEXT_EDITOR_SAMPLES,
  samplePictureSource,
} from './text-editor.fixture';

/**
 * An editor that takes pictures. The upload here never leaves the browser:
 * it measures the file, names it by its size and answers at once, where the
 * product sends it to storage first.
 */
@Component({
  selector: 'sc-ex-text-editor-pictures',
  imports: [UiTextEditor],
  template: `
    <ui-text-editor
      class="sc-text-editor-column"
      data-sc-verbatim
      [uiMarkdown]="sample().withPicture"
      [uiWords]="sample().words"
      [uiLabel]="sample().label"
      [uiPlaceholder]="sample().placeholder"
      [uiImageUpload]="upload"
      [uiImageSource]="source"
    />
  `,
  styleUrl: './text-editor.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextEditorPicturesExample {
  private readonly samples = inject(SampleLanguage);
  /** The pictures taken here, by id, as addresses of their own files. */
  private readonly taken = new Map<string, string>();
  private count = 0;

  protected readonly sample = computed(
    () => TEXT_EDITOR_SAMPLES[this.samples.language()],
  );

  protected readonly upload = async (
    file: File,
  ): Promise<UiRichImageUpload> => {
    try {
      const bitmap = await createImageBitmap(file);
      const { width, height } = bitmap;
      bitmap.close();
      this.count += 1;
      const imageId = ProgramImageId.of(
        `taken-${this.count}_${width}x${height}`,
      );
      this.taken.set(imageId, URL.createObjectURL(file));
      return { imageId, refusal: null };
    } catch {
      return { imageId: null, refusal: this.sample().uploadFailed };
    }
  };

  protected readonly source = (imageId: string): string | null =>
    this.taken.get(imageId) ?? samplePictureSource(imageId);
}
