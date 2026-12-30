import { describe, expect, it } from 'vitest';
import {
  deepFreeze,
  FIXTURE_TIME_ZONE,
  localDate,
} from '@creativo/domains/contracts/testing';
import { CalendarFileSystem } from './calendar-file.system';

const march = deepFreeze({
  today: localDate('2026-03-26'),
  zone: FIXTURE_TIME_ZONE,
  linkedRefresh: false,
});
function calendar(...events: string[]) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    ...events.flatMap((event) => ['BEGIN:VEVENT', event, 'END:VEVENT']),
    'END:VCALENDAR',
  ].join('\r\n');
}
const lunch = 'DTSTART:20260327T120000\nDTEND:20260327T130000';

describe('CalendarFileSystem', () => {
  it('reads only busy geometry, unfolds lines and combines overlapping, duplicate and touching events', () => {
    const file = calendar(
      lunch,
      lunch,
      lunch + '\nSTATUS:CANCELLED',
      'TRANSP:TRANSPARENT\nDTSTART:20260327T110000\nDTEND:20260327T120000',
      'SUMMARY:Sensitive\n  visit\nUID:secret\nLOCATION:Secret\nDTSTART:20260327T130000\nDTEND:20260327T143000\nBEGIN:VALARM\nDESCRIPTION:Secret\nEND:VALARM',
      'DTSTART:20260327T133000\nDTEND:20260327T140000',
    );
    const before = JSON.stringify(march);
    const rows = CalendarFileSystem.read(file, march);
    expect(rows).toEqual([
      { localDate: '2026-03-27', startMinutes: 720, endMinutes: 870 },
    ]);
    expect(CalendarFileSystem.read(file, march)).toEqual(rows);
    expect(JSON.stringify(march)).toEqual(before);
  });

  it('converts UTC and named zones through the shop clock before and after DST', () => {
    expect(
      CalendarFileSystem.read(
        calendar(
          'DTSTART:20260328T100000Z\nDTEND:20260328T110000Z',
          'DTSTART:20260329T100000Z\nDTEND:20260329T110000Z',
          'DTSTART;TZID=Europe/London:20260330T100000\nDTEND;TZID=Europe/London:20260330T110000',
        ),
        march,
      ),
    ).toEqual([
      { localDate: '2026-03-28', startMinutes: 720, endMinutes: 780 },
      { localDate: '2026-03-29', startMinutes: 780, endMinutes: 840 },
      { localDate: '2026-03-30', startMinutes: 720, endMinutes: 780 },
    ]);
    expect(
      CalendarFileSystem.read(
        calendar('DTSTART:20261025T033000\nDTEND:20261025T043000'),
        { ...march, today: localDate('2026-10-25') },
      ),
    ).toEqual([
      { localDate: '2026-10-25', startMinutes: 210, endMinutes: 270 },
    ]);
  });

  it('splits overnight events, uses exclusive all-day ends, clips days to the import window', () => {
    expect(
      CalendarFileSystem.read(
        calendar(
          'DTSTART;VALUE=DATE:20260325\nDTEND;VALUE=DATE:20260327',
          'DTSTART:20260328T235000\nDTEND:20260329T002000',
          'DTSTART;VALUE=DATE:20260330',
          'DTSTART;VALUE=DATE:20260624',
        ),
        march,
      ),
    ).toEqual([
      { localDate: '2026-03-26', startMinutes: 0, endMinutes: 1440 },
      { localDate: '2026-03-28', startMinutes: 1430, endMinutes: 1440 },
      { localDate: '2026-03-29', startMinutes: 0, endMinutes: 20 },
      { localDate: '2026-03-30', startMinutes: 0, endMinutes: 1440 },
    ]);
  });

  it('preserves local hours across DST, expands weekdays, and applies EXDATE after counting', () => {
    const file = calendar(
      'DTSTART;TZID=Europe/Sofia:20260327T100000\nDTEND;TZID=Europe/Sofia:20260327T110000' +
        '\nRRULE:FREQ=WEEKLY;BYDAY=MO,FR;COUNT=5\nEXDATE;TZID=Europe/Sofia:20260330T100000,20260403T100000' +
        '\nEXDATE:20260406T070000Z',
    );
    expect(CalendarFileSystem.read(file, march)).toEqual([
      { localDate: '2026-03-27', startMinutes: 600, endMinutes: 660 },
      { localDate: '2026-04-10', startMinutes: 600, endMinutes: 660 },
    ]);
  });

  it('uses inclusive UNTIL in the source zone and supports interval and whole-day exclusions', () => {
    const event =
      'DTSTART:20260327T100000Z\nDTEND:20260327T110000Z\nRRULE:FREQ=DAILY;INTERVAL=2;UNTIL=';
    expect(
      CalendarFileSystem.read(calendar(event + '20260402T095959Z'), march),
    ).toEqual([
      { localDate: '2026-03-27', startMinutes: 720, endMinutes: 780 },
      { localDate: '2026-03-29', startMinutes: 780, endMinutes: 840 },
      { localDate: '2026-03-31', startMinutes: 780, endMinutes: 840 },
    ]);
    expect(
      CalendarFileSystem.read(calendar(event + '20260402T100000Z'), march),
    ).toHaveLength(4);
    expect(
      CalendarFileSystem.read(
        calendar(
          'DTSTART;VALUE=DATE:20260327' +
            '\nRRULE:FREQ=DAILY;UNTIL=20260329\nEXDATE;VALUE=DATE:20260328',
        ),
        march,
      ),
    ).toEqual([
      { localDate: '2026-03-27', startMinutes: 0, endMinutes: 1440 },
      { localDate: '2026-03-29', startMinutes: 0, endMinutes: 1440 },
    ]);
  });

  it('preserves the elapsed duration of a timed series across the spring gap', () => {
    const file = calendar(
      'DTSTART;TZID=Europe/Sofia:20260328T023000\nDTEND;TZID=Europe/Sofia:20260328T043000' +
        '\nRRULE:FREQ=DAILY;COUNT=3',
    );
    expect(CalendarFileSystem.read(file, march)).toEqual([
      { localDate: '2026-03-28', startMinutes: 150, endMinutes: 270 },
      { localDate: '2026-03-29', startMinutes: 150, endMinutes: 330 },
      { localDate: '2026-03-30', startMinutes: 150, endMinutes: 270 },
    ]);
  });

  it('rejects a second-pass end that would free time occupied on the first pass', () => {
    const october = { ...march, today: localDate('2026-10-24') };
    const event = 'DTSTART:20261025T003000Z\nDTEND:20261025T014500Z';
    expect(CalendarFileSystem.read(calendar(event), october)).toBeNull();
    const recurring =
      event.replaceAll('20261025', '20261024') + '\nRRULE:FREQ=DAILY;COUNT=2';
    expect(CalendarFileSystem.read(calendar(recurring), october)).toBeNull();
    expect(
      CalendarFileSystem.read(
        calendar(event.replace('014500Z', '004500Z')),
        october,
      ),
    ).toEqual([
      { localDate: '2026-10-25', startMinutes: 210, endMinutes: 225 },
    ]);
  });

  it('compares UNTIL by instant in the repeated hour and keeps the first start offset', () => {
    const october = { ...march, today: localDate('2026-10-24') };
    const file = calendar(
      'DTSTART;TZID=Europe/Sofia:20261024T033000\nDTEND;TZID=Europe/Sofia:20261024T053000' +
        '\nRRULE:FREQ=DAILY;UNTIL=20261025T011500Z',
    );
    // 03:30 EEST is 00:30 UTC, before 03:15 EET at 01:15 UTC.
    const expected = [
      { localDate: '2026-10-24', startMinutes: 210, endMinutes: 330 },
      { localDate: '2026-10-25', startMinutes: 210, endMinutes: 270 },
    ];
    expect(CalendarFileSystem.read(file, october)).toEqual(expected);
    expect(
      CalendarFileSystem.read(file.replace('011500Z', '003000Z'), october),
    ).toEqual(expected);
    expect(
      CalendarFileSystem.read(file.replace('011500Z', '002959Z'), october),
    ).toEqual(expected.slice(0, 1));
  });

  it('expands one monthly anchor and annual anniversaries, skipping missing dates', () => {
    const month = calendar(
      'DTSTART;VALUE=DATE:20260331\nRRULE:FREQ=MONTHLY;BYMONTHDAY=31;COUNT=2',
    );
    const actual = CalendarFileSystem.read(month, march);
    expect(actual?.map((row) => row.localDate)).toEqual([
      '2026-03-31',
      '2026-05-31',
    ]);
    expect(
      CalendarFileSystem.read(month.replace(';BYMONTHDAY=31', ''), march),
    ).toEqual(actual);
    for (const [by, days] of [
      ['4FR', ['2026-03-27', '2026-04-24', '2026-05-22']],
      ['-1FR', ['2026-03-27', '2026-04-24', '2026-05-29']],
    ] as const) {
      const file = calendar(
        lunch + '\nRRULE:FREQ=MONTHLY;BYDAY=' + by + ';COUNT=3',
      );
      expect(
        CalendarFileSystem.read(file, march)?.map((row) => row.localDate),
      ).toEqual(days);
    }
    const yearly = calendar(
      'DTSTART;VALUE=DATE:20250330\nRRULE:FREQ=YEARLY;COUNT=2',
    );
    expect(
      CalendarFileSystem.read(yearly, march)?.map((row) => row.localDate),
    ).toEqual(['2026-03-30']);
    expect(CalendarFileSystem.read(month, march)).toEqual(actual);
  });

  it('seeks to a rolling snapshot without restarting an identified, open-ended rule', () => {
    const file = calendar(
      'UID:former\nDTSTART:20000101T100000\nDTEND:20000101T110000\nRRULE:FREQ=DAILY',
    );
    const before = JSON.stringify(march);
    const rows = CalendarFileSystem.read(file, march);
    expect(rows).toHaveLength(90);
    expect(rows?.at(0)).toEqual({
      localDate: march.today,
      startMinutes: 600,
      endMinutes: 660,
    });
    expect(rows?.at(-1)?.localDate).toBe('2026-06-23');
    const next = CalendarFileSystem.read(file, {
      ...march,
      today: localDate('2026-03-27'),
    });
    expect(next?.slice(0, -1)).toEqual(rows?.slice(1));
    expect(CalendarFileSystem.read(file, march)).toEqual(rows);
    expect(JSON.stringify(march)).toBe(before);
  });

  it('resolves moved and cancelled instances out of order without exposing their identities', () => {
    const parent = 'UID:private\n' + lunch + '\nRRULE:FREQ=WEEKLY;COUNT=3';
    const moved =
      'UID:private\nRECURRENCE-ID:20260327T100000Z\nDTSTART:20260328T151500\nDTEND:20260328T161500';
    const cancelled =
      'UID:private\nRECURRENCE-ID:20260403T120000\nSTATUS:CANCELLED';
    const expected = [
      { localDate: '2026-03-28', startMinutes: 915, endMinutes: 975 },
      { localDate: '2026-04-10', startMinutes: 720, endMinutes: 780 },
    ];
    expect(
      CalendarFileSystem.read(calendar(moved, cancelled, parent), march),
    ).toEqual(expected);
    expect(
      CalendarFileSystem.read(calendar(parent, moved, cancelled), march),
    ).toEqual(expected);
    for (const invalid of [
      calendar(moved),
      calendar(parent, parent),
      calendar(parent, moved, moved),
      calendar(parent, cancelled.replace('120000', '121500')),
      calendar(parent, moved.replace('20260327', '20260328')),
      calendar(
        parent,
        moved.replace('RECURRENCE-ID:', 'RECURRENCE-ID;RANGE=THISANDFUTURE:'),
      ),
      calendar(parent, moved.replace('UID:private', 'UID:different')),
    ])
      expect(CalendarFileSystem.read(invalid, march)).toBeNull();
  });

  it('handles carry-in, moves from outside the window and all-day cancellations', () => {
    const allDay =
      'UID:days\nDTSTART;VALUE=DATE:20260326\nRRULE:FREQ=DAILY;COUNT=2';
    expect(
      CalendarFileSystem.read(
        calendar(
          allDay,
          'UID:days\nRECURRENCE-ID;VALUE=DATE:20260326\nSTATUS:CANCELLED',
        ),
        march,
      ),
    ).toEqual([{ localDate: '2026-03-27', startMinutes: 0, endMinutes: 1440 }]);
    const night =
      'UID:late\nDTSTART:20260325T230000\nDTEND:20260326T010000\nRRULE:FREQ=YEARLY';
    const moved =
      'UID:late\nRECURRENCE-ID:20270325T230000\nDTSTART:20260420T120000\nDTEND:20260420T130000';
    expect(CalendarFileSystem.read(calendar(night, moved), march)).toEqual([
      { localDate: march.today, startMinutes: 0, endMinutes: 60 },
      { localDate: '2026-04-20', startMinutes: 720, endMinutes: 780 },
    ]);
  });

  it('refuses anonymous open rules, inconsistent, unsupported or oversized series', () => {
    for (const invalid of [
      'FREQ=DAILY;COUNT=367',
      'FREQ=DAILY;UNTIL=20300101T100000Z',
      'FREQ=WEEKLY',
      'FREQ=WEEKLY;BYDAY=TU;COUNT=3',
      'FREQ=MONTHLY;BYMONTHDAY=17;COUNT=2',
      'FREQ=MONTHLY;BYDAY=1FR;COUNT=2',
      'FREQ=MONTHLY;BYDAY=4FR;BYMONTHDAY=27;COUNT=2',
      'FREQ=MONTHLY;BYDAY=FR;COUNT=2',
      'FREQ=YEARLY;BYMONTHDAY=27;COUNT=2',
      'FREQ=DAILY;COUNT=4;UNTIL=20260405T000000Z',
      'FREQ=WEEKLY;COUNT=2;WKST=SU',
      'FREQ=DAILY;COUNT=4\nRECURRENCE-ID:20260327T120000',
    ]) {
      expect(
        CalendarFileSystem.read(calendar(lunch + '\nRRULE:' + invalid), march),
        invalid,
      ).toBeNull();
    }
  });

  it('accepts a complete empty snapshot only when refreshing a linked calendar', () => {
    const linked = deepFreeze({ ...march, linkedRefresh: true });
    const empty = calendar().replace(
      'END:VCALENDAR',
      'PRODID:-//Calendar//EN\r\nEND:VCALENDAR',
    );
    expect(CalendarFileSystem.read(empty, march)).toBeNull();
    expect(CalendarFileSystem.read(empty, linked)).toEqual([]);
    expect(
      CalendarFileSystem.read(
        empty.replace('PRODID:', 'METHOD:PUBLISH\nPRODID:'),
        linked,
      ),
    ).toEqual([]);
    for (const invalid of [
      '',
      calendar(),
      empty.slice(0, -1),
      empty.replace('-//Calendar//EN', '  '),
      empty.replace('VERSION:2.0', 'VERSION:1.0'),
      empty.replace('VERSION:2.0', 'VERSION:2.0\nVERSION:2.0'),
      empty.replace('VERSION:2.0', 'VERSION:2.0\nMETHOD:CANCEL'),
      empty.replace('PRODID:', 'BEGIN:VTODO\nEND:VTODO\nPRODID:'),
      empty.replace('PRODID:', 'DTSTART:20260327T120000\nPRODID:'),
    ]) {
      expect(CalendarFileSystem.read(invalid, linked), invalid).toBeNull();
    }
  });

  it('refuses the whole file on gaps, invalid dates, unknown zones, recurrence, truncation and oversized input', () => {
    for (const bad of [
      'DTSTART:20260329T033000\nDTEND:20260329T040000',
      'DTSTART:20260230T100000\nDTEND:20260329T120000',
      'DTSTART;TZID=No/Such:20260329T100000\nDTEND:20260329T120000',
      lunch + '\nRRULE:FREQ=WEEKLY',
      lunch + '\nDTEND:20260328T130000',
      'DTSTART:20260329T113000',
      'DTSTART:20260328T123015\nDTEND:20260328T130000',
    ])
      expect(CalendarFileSystem.read(calendar(lunch, bad), march)).toBeNull();
    for (const bad of [
      calendar(lunch).slice(0, -1),
      calendar(),
      calendar(...Array<string>(501).fill(lunch)),
      calendar(lunch + '\nSUMMARY:' + 'x'.repeat(CalendarFileSystem.maxBytes)),
    ]) {
      expect(CalendarFileSystem.read(bad, march)).toBeNull();
    }
  });
});
