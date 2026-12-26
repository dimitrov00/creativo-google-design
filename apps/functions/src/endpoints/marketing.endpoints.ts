import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  addProgramImage as addProgramImagePipeline,
  sweepOrphanProgramImages,
  sweepProgramImages,
} from '@creativo/domains/marketing/pipelines';
import { retryingTrigger } from '../edge';
import { CRON_TIME_ZONE } from '../lib/cron-zone';
import {
  COURSE_BODY_DOC,
  EVENT_BODY_DOC,
  LOG_DIGEST_SECRETS,
  POSITION_BODY_DOC,
  plain,
  root,
  wiredCallable,
} from '../runtime';
import {
  decodeAddProgramImage,
  decodeSweepProgramImagesEvent,
} from '../wire/programs.wire';
import { failOnRefusal, type DocumentWriteEvent } from '../wire/triggers.wire';
import { refusalOf } from '../wire/wire-read';

const SWEEP_POSITION_IMAGES_FN = 'sweepPositionImagesOnBodyChange';

/** One description's write, swept: the pictures it no longer names are removed (none decoded: nothing to do). */
async function sweepProgramImagesFrom(
  event: DocumentWriteEvent<{ readonly docId: string }>,
): Promise<void> {
  const cmd = decodeSweepProgramImagesEvent(event);
  if (cmd === null) return;
  failOnRefusal(await sweepProgramImages(root.programImages())(cmd));
}

const SWEEP_COURSE_IMAGES_FN = 'sweepCourseImagesOnBodyChange';

const SWEEP_EVENT_IMAGES_FN = 'sweepEventImagesOnBodyChange';

export function createMarketingEndpoints() {
  /**
   * A picture for a role's, a course's or an event's description, taken from
   * an upload the caller staged under their own account and copied into the
   * description's folder under `media/`
   * (`docs/architecture/decisions/2026-11-27-rich-text-for-programs-and-posts.md`).
   */
  const addProgramImage = onCall(
    LOG_DIGEST_SECRETS,
    wiredCallable(
      plain(Callables.AddProgramImage, null),
      root.programImages,
      decodeAddProgramImage,
      (ports, cmd) => addProgramImagePipeline(ports)(cmd),
      refusalOf,
    ),
  );

  /** A role's description saved or removed — retried: the sweep deletes what is not named, and a second run finds nothing. */
  const sweepPositionImagesOnBodyChange = onDocumentWritten(
    { document: POSITION_BODY_DOC, retry: true },
    retryingTrigger(
      { fn: SWEEP_POSITION_IMAGES_FN, timeoutSeconds: null },
      root.edge,
      sweepProgramImagesFrom,
    ),
  );

  /** A course's description saved or removed. */
  const sweepCourseImagesOnBodyChange = onDocumentWritten(
    { document: COURSE_BODY_DOC, retry: true },
    retryingTrigger(
      { fn: SWEEP_COURSE_IMAGES_FN, timeoutSeconds: null },
      root.edge,
      sweepProgramImagesFrom,
    ),
  );

  /** An event's description saved or removed. */
  const sweepEventImagesOnBodyChange = onDocumentWritten(
    { document: EVENT_BODY_DOC, retry: true },
    retryingTrigger(
      { fn: SWEEP_EVENT_IMAGES_FN, timeoutSeconds: null },
      root.edge,
      sweepProgramImagesFrom,
    ),
  );

  /**
   * 05:00 — after the other nightly jobs: the pictures no stored
   * description names, a day old or more,
   * removed from every description's folder: those of a role, a course or an
   * event that was never saved, and of an edit that was abandoned (a
   * description's own write sweeps the rest at once). A folder that could
   * not be read or an object that could not be deleted is logged and tried
   * again by the next run; the run itself fails only when the folders cannot
   * be listed.
   */
  const sweepProgramImagesDaily = onSchedule(
    { schedule: 'every day 05:00', timeZone: CRON_TIME_ZONE, retryCount: 3 },
    async () => {
      failOnRefusal(await sweepOrphanProgramImages(root.programImageSweep())());
    },
  );

  return {
    addProgramImage,
    sweepPositionImagesOnBodyChange,
    sweepCourseImagesOnBodyChange,
    sweepEventImagesOnBodyChange,
    sweepProgramImagesDaily,
  };
}
