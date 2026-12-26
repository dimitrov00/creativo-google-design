import { localDate } from '@creativo/domains/contracts/testing';
import type { ScheduleWords } from './service-schedule.presenter';

/*
 * The schedule's words as the two i18n files say them
 * (`admin.services.schedule.*`, `admin.services.launch.from`), shared by the presenters' specs.
 */

/** The shop's today in these specs: 1 March is in its year. */
export const TODAY = localDate('2027-01-15');

export const BG_WORDS: ScheduleWords = {
  from: (day) => `От ${day}`,
  changeFrom: (day) => `Промяна от ${day}`,
  draft: 'Чернова',
  launchFrom: (day) => `Нова от ${day}`,
  name: (name) => `име „${name}“`,
  description: 'ново описание',
  category: (name) => `в „${name}“`,
  chair: {
    none: 'Няма',
    before: (minutes) => `${minutes} мин преди`,
    after: (minutes) => `${minutes} мин след`,
    both: (before, after) => `${before} + ${after} мин`,
  },
};

export const EN_WORDS: ScheduleWords = {
  from: (day) => `From ${day}`,
  changeFrom: (day) => `Change from ${day}`,
  draft: 'Draft',
  launchFrom: (day) => `New from ${day}`,
  name: (name) => `named “${name}”`,
  description: 'new description',
  category: (name) => `in “${name}”`,
  chair: {
    none: 'None',
    before: (minutes) => `${minutes} min before`,
    after: (minutes) => `${minutes} min after`,
    both: (before, after) => `${before} + ${after} min`,
  },
};
