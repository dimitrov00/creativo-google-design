import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { CHAPTERS, placeOf } from '@creativo/showcase/catalog/navigation';

const SITE = 'Creativo Design System';

/** What a route is called: its page, its chapter, or the element it names. */
export function titleOfPath(path: string): string {
  if (path === '/' || path === '') return SITE;
  const place = placeOf(path);
  if (place !== null) return `${place.entry.name} · ${SITE}`;
  const [, section, name] = path.split('/');
  if (section === 'chapter') {
    const chapter = CHAPTERS.find((group) => group.id === name);
    if (chapter !== undefined) return `${chapter.title} · ${SITE}`;
  }
  if (section === 'reference' && name !== undefined && name !== '') {
    return `${decodeURIComponent(name)} · ${SITE}`;
  }
  return SITE;
}

/**
 * Every page names its own tab. The names come from the catalogue, the one
 * table of contents, so a tab, the history and a screen reader's «page
 * loaded» all say what the sidebar says.
 */
@Injectable({ providedIn: 'root' })
export class ScTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.title.setTitle(titleOfPath(snapshot.url.split(/[?#]/)[0] ?? '/'));
  }
}
