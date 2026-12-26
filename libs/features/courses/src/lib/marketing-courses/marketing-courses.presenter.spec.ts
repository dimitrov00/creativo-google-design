import { ContactMethod } from '@creativo/domains/marketing/components';
import { RichText } from '@creativo/domains/foundation/components';
import { courseOf } from '@creativo/domains/marketing/testing';
import { textFixture } from '@creativo/domains/contracts/testing';
import { courseSheetVm } from './marketing-courses.presenter';

const INSTAGRAM = 'https://instagram.com/shop';

describe('courseSheetVm', () => {
  const course = courseOf('course_1', {
    title: textFixture('Fading', 'Фейд'),
    description: textFixture('Six weeks', 'Шест седмици'),
    startsLabel: textFixture('Spring 2026', 'Пролет 2026'),
  });

  it('words the course in the active language, with when it starts', () => {
    const vm = courseSheetVm({
      course,
      body: null,
      lang: 'bg',
      fallbackHref: INSTAGRAM,
    });
    expect(vm.title).toBe('Фейд');
    expect(vm.summary).toBe('Шест седмици');
    expect(vm.whenLine).toBe('Пролет 2026');
    expect(vm.body).toBeNull();
  });

  it('prints no when line for a course with no starts label', () => {
    const vm = courseSheetVm({
      course: { ...course, startsLabel: null },
      body: null,
      lang: 'en',
      fallbackHref: INSTAGRAM,
    });
    expect(vm.whenLine).toBeNull();
  });

  it('hands on the description as blocks, in the active language', () => {
    const body = textFixture('# What you learn', '# Какво учиш');
    expect(
      courseSheetVm({ course, body, lang: 'en', fallbackHref: INSTAGRAM }).body,
    ).toEqual([RichText.heading(1, [RichText.span('What you learn')])]);
    expect(
      courseSheetVm({ course, body, lang: 'bg', fallbackHref: INSTAGRAM }).body,
    ).toEqual([RichText.heading(1, [RichText.span('Какво учиш')])]);
  });

  it('answers a course with no way of its own through the shop’s Instagram', () => {
    const vm = courseSheetVm({
      course: { ...course, contacts: [] },
      body: null,
      lang: 'en',
      fallbackHref: INSTAGRAM,
    });
    expect(vm.contacts).toEqual([
      { contactMethod: ContactMethod.Instagram, href: INSTAGRAM },
    ]);
  });

  it('is pure: same input, same output', () => {
    const input = { course, body: null, lang: 'en', fallbackHref: INSTAGRAM };
    expect(courseSheetVm(input)).toEqual(courseSheetVm(input));
  });
});
