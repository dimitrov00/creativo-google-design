import { expect, test } from '@playwright/test';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import { attemptKey } from './support/attempt-key';
import {
  readBarberBusyDay,
  readScheduleException,
  removeAppointment,
  seedUpcomingAppointment,
  seedUserProfile,
  seedWalkInDesk,
} from './support/seed-firestore';
import { signInAs } from './support/sign-in';

test('staff review busy-only imports, decline overlaps and replace or remove their own blocks', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const run = 'calendar-' + attemptKey(test.info());
  const staff = run + '-staff';
  const client = run + '-client';
  const appointment = run + '-appointment';
  const roles = [Role.Receptionist] as const;
  const desk = await seedWalkInDesk(run, true);
  const day = LocalDate.addDays(desk.localDate, 5);
  const stamp = day.replaceAll('-', '');
  const chair = desk.barberId;
  const sent: string[] = [];
  const sheet = page.getByTestId('calendar-import');
  const current = () => readScheduleException(chair, day);
  const open = async (keyboard = false) => {
    const trigger = page.getByTestId('staff-add-trigger');
    await trigger.click();
    // The closed popover already owns the menu item. Enter only works once
    // the menu has actually opened and the button can receive focus.
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const calendar = page.getByTestId('staff-add-calendar');
    await expect(calendar).toBeVisible();
    if (keyboard) await calendar.press('Enter');
    else await calendar.click();
    await expect(sheet).toBeVisible({ timeout: 30_000 });
    await expect(sheet.getByTestId('calendar-chair-value')).toHaveText(/\S/);
    await sheet.getByTestId('calendar-chair').click();
    await page.getByTestId('calendar-chair-' + chair).click();
    await expect(sheet.getByTestId('calendar-chair-value')).toContainText(
      'Симеон',
    );
  };
  const upload = async (hour: number, extra: string[] = []) => {
    const file = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:private-calendar-2026',
      'SUMMARY:private-calendar-title',
      'DESCRIPTION:private-calendar-details',
      'DTSTART;TZID=Europe/Sofia:' + stamp + 'T' + String(hour) + '0000',
      'DTEND;TZID=Europe/Sofia:' + stamp + 'T' + String(hour + 1) + '0000',
      ...extra,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    await sheet.getByTestId('calendar-file').setInputFiles({
      name: 'private-calendar.ics',
      mimeType: 'text/calendar',
      buffer: Buffer.from(file),
    });
  };
  try {
    await seedUserProfile(staff, { roles });
    await seedUserProfile(client);
    await seedUpcomingAppointment(
      appointment,
      client,
      day + 'T10:00:00',
      chair,
    );
    await expect
      .poll(() => readBarberBusyDay(chair, day), { timeout: 60_000 })
      .toMatchObject({
        blocks: expect.arrayContaining([
          expect.objectContaining({ startMinutes: 600 }),
        ]),
      });
    await signInAs(page, staff, roles);
    page.on('request', (request) => {
      if (
        request.url().endsWith('/setDayExceptions') &&
        request.method() === 'POST'
      ) {
        sent.push(request.postData() ?? '');
      }
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/staff/schedule?view=agenda&day=' + day);
    await open(true);
    await upload(11, ['RRULE:FREQ=MONTHLY;BYDAY=MO,TU;COUNT=2']);
    await expect(sheet.getByTestId('calendar-error')).toBeVisible();
    expect(sent).toHaveLength(0);
    await upload(10);
    await expect(sheet.getByTestId('calendar-conflict')).toContainText(day, {
      timeout: 30_000,
    });
    await expect(sheet.getByTestId('calendar-save')).toHaveCount(0);
    const next = LocalDate.addDays(day, 7).replaceAll('-', '');
    await upload(12, [
      'RRULE:FREQ=WEEKLY;COUNT=2',
      'EXDATE;TZID=Europe/Sofia:' + next + 'T120000',
    ]);
    await expect(sheet.getByTestId('calendar-next')).toContainText(
      '12:00–13:00',
    );
    expect(await current()).toBeNull();
    await sheet.getByTestId('calendar-save').press('Enter');
    await expect(sheet).toBeHidden({ timeout: 30_000 });
    expect((await current())?.['exceptionRanges']).toEqual([
      { startMinutes: 720, endMinutes: 780 },
    ]);
    await page.setViewportSize({ width: 1200, height: 850 });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'showOpenFilePicker', {
        configurable: true,
        value: async () => [
          await (
            await navigator.storage.getDirectory()
          ).getFileHandle('private-calendar.ics'),
        ],
      });
    });
    await page.reload();
    await open();
    await upload(12);
    await expect(sheet.getByTestId('calendar-unchanged')).toBeVisible();
    await upload(11, [
      'RRULE:FREQ=WEEKLY;COUNT=2',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:private-calendar-2026',
      'RECURRENCE-ID;TZID=Europe/Sofia:' + stamp + 'T110000',
      'DTSTART;TZID=Europe/Sofia:' + stamp + 'T150000',
      'DTEND;TZID=Europe/Sofia:' + stamp + 'T160000',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:private-calendar-2026',
      'RECURRENCE-ID;TZID=Europe/Sofia:' + next + 'T110000',
      'STATUS:CANCELLED',
    ]);
    await expect(sheet.getByTestId('calendar-next')).toHaveCount(1);
    await expect(sheet.getByTestId('calendar-next')).toContainText(
      '15:00–16:00',
    );
    await upload(11, ['RRULE:FREQ=MONTHLY;COUNT=2']);
    await expect(sheet.getByTestId('calendar-next')).toHaveCount(2);
    // Hand a real browser file handle to the app without an operating system
    // picker. Only the picker is stubbed. Updates replace the file on disk.
    const write = async (
      hour: number,
      mode: 'busy' | 'cancelled' | 'deleted' = 'busy',
    ) =>
      page.evaluate(
        async ({ hour, stamp, mode }) => {
          const root = await navigator.storage.getDirectory();
          const handle = await root.getFileHandle('private-calendar.ics', {
            create: true,
          });
          const stream = await handle.createWritable();
          const event = [
            'BEGIN:VEVENT',
            'SUMMARY:private-calendar-details',
            'DTSTART:' + stamp + 'T' + hour + '0000',
            'DTEND:' + stamp + 'T' + (hour + 1) + '0000',
            ...(mode === 'cancelled' ? ['STATUS:CANCELLED'] : []),
            'END:VEVENT',
          ];
          await stream.write(
            [
              'BEGIN:VCALENDAR',
              'VERSION:2.0',
              'PRODID:-//Creativo//Calendar test//EN',
              ...(mode === 'deleted' ? [] : event),
              'END:VCALENDAR',
            ].join('\r\n'),
          );
          await stream.close();
        },
        { hour, stamp, mode },
      );
    await write(13, 'deleted');
    await sheet.getByTestId('calendar-connect').click();
    await expect(sheet.getByTestId('calendar-error')).toBeVisible();
    await expect(sheet.getByTestId('calendar-refresh')).toHaveCount(0);
    await expect(sheet.getByTestId('calendar-remove')).toHaveCount(0);
    await write(13);
    await sheet.getByTestId('calendar-connect').click();
    await expect(sheet.getByTestId('calendar-refresh')).toBeVisible();
    await expect(sheet.getByTestId('calendar-next')).toHaveCount(1);
    await expect(sheet.getByTestId('calendar-next')).toContainText(
      '13:00–14:00',
    );
    await write(14);
    await sheet.getByTestId('calendar-save').click();
    await expect(sheet.getByTestId('calendar-error')).toBeVisible();
    expect((await current())?.['exceptionRanges']).toEqual([
      { startMinutes: 720, endMinutes: 780 },
    ]);
    await sheet.getByTestId('calendar-refresh').click();
    await expect(sheet.getByTestId('calendar-previous')).toContainText(
      '12:00–13:00',
    );
    await expect(sheet.getByTestId('calendar-next')).toContainText(
      '14:00–15:00',
    );
    await sheet.getByTestId('calendar-save').click();
    await expect(sheet).toBeHidden({ timeout: 30_000 });
    expect((await current())?.['exceptionRanges']).toEqual([
      { startMinutes: 840, endMinutes: 900 },
    ]);
    await page.getByTestId('staff-toast').getByRole('button').click();
    await open();
    await expect(sheet.getByTestId('calendar-refresh')).toBeVisible();
    await sheet.getByTestId('calendar-refresh').click();
    await expect(sheet.getByTestId('calendar-unchanged')).toBeVisible();
    // A linked refresh may propose deletion when the last event has gone.
    // The operator must confirm and the file must still have no busy time.
    await write(14, 'cancelled');
    await sheet.getByTestId('calendar-refresh').click();
    await expect(sheet.getByTestId('calendar-remove')).toBeVisible();
    expect((await current())?.['exceptionRanges']).toEqual([
      { startMinutes: 840, endMinutes: 900 },
    ]);
    await write(14);
    await sheet.getByTestId('calendar-remove').click();
    await expect(sheet.getByTestId('calendar-error')).toBeVisible();
    await sheet.getByTestId('calendar-refresh').click();
    await expect(sheet.getByTestId('calendar-unchanged')).toBeVisible();
    // A complete linked calendar with no VEVENTs requires the same explicit
    // removal review and must keep the link available for future updates.
    await write(14, 'deleted');
    await sheet.getByTestId('calendar-refresh').click();
    await expect(sheet.getByTestId('calendar-remove')).toBeVisible();
    expect((await current())?.['exceptionRanges']).toEqual([
      { startMinutes: 840, endMinutes: 900 },
    ]);
    await sheet.getByTestId('calendar-remove').click();
    await expect(sheet).toBeHidden({ timeout: 30_000 });
    expect(await current()).toBeNull();
    await page.getByTestId('staff-toast').getByRole('button').click();
    await open();
    await write(14);
    await sheet.getByTestId('calendar-refresh').click();
    await expect(sheet.getByTestId('calendar-next')).toContainText(
      '14:00–15:00',
    );
    await sheet.getByTestId('calendar-save').click();
    await expect(sheet).toBeHidden({ timeout: 30_000 });
    await page.getByTestId('staff-toast').getByRole('button').click();
    await open();
    await sheet.getByTestId('calendar-forget').click();
    await expect(sheet.getByTestId('calendar-refresh')).toHaveCount(0);
    await expect(sheet.getByTestId('calendar-connect')).toBeVisible();
    expect((await current())?.['exceptionRanges']).toEqual([
      { startMinutes: 840, endMinutes: 900 },
    ]);
    await sheet.getByTestId('calendar-connect').click();
    await expect(sheet.getByTestId('calendar-unchanged')).toBeVisible();
    await page.evaluate(async () =>
      (await navigator.storage.getDirectory()).removeEntry(
        'private-calendar.ics',
      ),
    );
    await sheet.getByTestId('calendar-refresh').click();
    await expect(sheet.getByTestId('calendar-error')).toBeVisible();
    await expect(sheet.getByTestId('calendar-connect')).toBeVisible();
    await expect(sheet.getByTestId('calendar-unchanged')).toHaveCount(0);
    await sheet.getByTestId('calendar-clear').click();
    await expect(sheet.getByTestId('calendar-previous')).toContainText(
      '14:00–15:00',
    );
    await sheet.getByTestId('calendar-remove').click();
    await expect(sheet).toBeHidden({ timeout: 30_000 });
    expect(await current()).toBeNull();
    expect(sent.length).toBeGreaterThanOrEqual(8);
    expect(sent.join('')).not.toContain('private-calendar');
  } finally {
    await removeAppointment(appointment);
    await desk.cleanup();
  }
});
