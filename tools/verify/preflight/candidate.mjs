// Local release review. Read built assets only. Never open a project or
// obtain credentials. The normal preflight still owns the live checks.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  checkBundle,
  checkEnvironment,
  scriptsUnder,
  scriptsWithPlaceholders,
  Verdict,
} from './preflight.mjs';

export function policyIssues(language, legal) {
  const issues = [];
  if (legal?.draft) issues.push(`${language} still includes the draft notice`);
  for (const page of ['terms', 'privacy']) {
    const sections = Object.entries(legal?.[page]?.sections ?? {});
    if (!sections.length) issues.push(`${language} is missing ${page}`);
    for (const [key, section] of sections) {
      // Preserve Markdown links to the other policy and to external sites.
      if (
        !section?.title?.trim() ||
        !section?.body?.trim() ||
        /\[[^\]\n]+\](?!\()/.test(section.title + ' ' + section.body)
      ) {
        issues.push(`${language} ${page}.${key} needs review`);
      }
    }
  }
  return issues;
}

export function candidateIssues({ projectId, dist, scripts, catalogue }) {
  const issues = [];
  const target = checkEnvironment({ projectId, env: {} });
  if (target.verdict !== Verdict.Pass) {
    if (!scripts.length) issues.push(`No built scripts under ${dist}`);
    for (const { path } of scriptsWithPlaceholders(scripts)) {
      issues.push(`${path} still carries a placeholder web configuration.`);
    }
    issues.push(
      'Provide the intended project ID in FIREBASE_PROJECT_ID for the local P4 comparison.',
    );
  } else {
    const bundle = checkBundle({ projectId, dist, scripts });
    if (bundle.verdict !== Verdict.Pass) issues.push(...bundle.lines);
  }
  for (const language of ['bg', 'en']) {
    issues.push(...policyIssues(language, catalogue[language]?.legal));
  }
  return issues;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const dist = 'dist/apps/web/browser';
  const scripts = scriptsUnder(dist);
  const catalogue = {};
  for (const language of ['bg', 'en']) {
    const file = join(dist, 'assets', 'i18n', language + '.json');
    catalogue[language] = JSON.parse(readFileSync(file, 'utf8'));
  }
  const issues = candidateIssues({
    projectId: process.env.FIREBASE_PROJECT_ID ?? '',
    dist,
    scripts,
    catalogue,
  });
  for (const issue of issues) console.error(issue);
  console.log(
    `Local bundle and policy review found ${issues.length} open items. Live preflight and owner approval remain separate.`,
  );
  if (issues.length) process.exitCode = 1;
}
