import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { UiTextDirective } from '@creativo/ui/foundations';
import { UiNotice } from '@creativo/ui/presentation';
import { pageOfElement } from '@creativo/showcase/catalog/navigation';
import { ElementDocs } from '@creativo/showcase/catalog/element-docs.service';
import { ScPage } from '@creativo/showcase/shared/page';
import { map } from 'rxjs';

/**
 * One element's generated entry: its purpose, facts and API, for an element
 * that has no page of examples yet (and a pointer to the page when it has).
 */
@Component({
  selector: 'cr-element-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ScPage, UiNotice, UiTextDirective],
  template: `
    <sc-page [scTitle]="name()" [scElements]="names()" scEyebrow="Reference">
      @if (page(); as examples) {
        <ui-notice uiTone="neutral" uiIcon="notice.info">
          <span uiNoticeTitle>This element has a page of examples</span>
          <a [routerLink]="examples.path" uiText uiFont="callout">{{
            examples.name
          }}</a>
        </ui-notice>
      } @else if (element()) {
        <ui-notice uiTone="neutral" uiIcon="notice.info">
          <span uiNoticeTitle>No examples yet</span>
          This entry is generated from the element's source. Its page of
          examples has not been written.
        </ui-notice>
      } @else if (docs.ready()) {
        <ui-notice uiTone="warning" uiIcon="notice.warning">
          <span uiNoticeTitle>No element answers to this name</span>
          <a routerLink="/reference" uiText uiFont="callout"
            >See every element</a
          >
        </ui-notice>
      }
    </sc-page>
  `,
})
export class ElementPage {
  protected readonly docs = inject(ElementDocs);

  protected readonly name = toSignal(
    inject(ActivatedRoute).paramMap.pipe(
      map((params) => params.get('name') ?? ''),
    ),
    { initialValue: '' },
  );

  protected readonly names = computed(() => [this.name()]);
  protected readonly element = computed(() => this.docs.find(this.name()));
  protected readonly page = computed(() => pageOfElement(this.name()));
}
