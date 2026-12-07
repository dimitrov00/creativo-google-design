import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { FullConfig } from '@playwright/test';
import { designCheckRunOf } from './inputs';
import {
  headerOf,
  mergeReports,
  partFileName,
  PROJECTS,
  reportMarkdown,
  type DesignCheckReport,
  type ProjectName,
} from './report';

/**
 * THE DESIGN CHECK'S GLOBAL TEARDOWN, in web and showcase modes: merges the
 * two projects' parts into `report.json` and `report.md`, and prints
 * `design check report: <run folder>/report.md` as the last line of the
 * test run. Playwright queues it before the global setup runs, so it runs
 * even when the setup stops the run; a part that is missing is a project
 * that did not finish. It never changes the exit code, which comes from the
 * projects' tests.
 */
export default async function globalTeardown(
  config: FullConfig,
): Promise<void> {
  try {
    const designCheck = designCheckRunOf(config.metadata);
    if (designCheck.inputs.checkMode !== 'screen') return;
    const folder = designCheck.runFolder;
    const parts: Partial<Record<ProjectName, DesignCheckReport | null>> = {};
    for (const project of PROJECTS) {
      parts[project] = await readPart(join(folder, partFileName(project)));
    }
    const report = mergeReports(headerOf(designCheck), parts);
    await mkdir(folder, { recursive: true });
    await writeFile(
      join(folder, 'report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    await writeFile(join(folder, 'report.md'), reportMarkdown(report));
    console.log(`design check report: ${join(folder, 'report.md')}`);
  } catch (error) {
    console.error(
      `design check: the report could not be written: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** A project's part, or `null` when it was never written or cannot be read. */
async function readPart(file: string): Promise<DesignCheckReport | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as DesignCheckReport;
  } catch {
    return null;
  }
}
