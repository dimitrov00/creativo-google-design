/**
 * Run the Cloud Functions watch build alongside the Angular dev server inside
 * `pnpm dev` (`firebase emulators:exec`), forwarding signals and exiting cleanly
 * when either child stops.
 */
import { spawn } from 'node:child_process';

const CHILDREN = [
  // `--deleteOutputPath=false`: by default the build wipes dist/apps/functions
  // before its first emit, and `pnpm dev` has already written the emulator's
  // `.env.*` and `.secret.local` there (tools/flags/write-functions-env.mjs).
  // Wiped, every function worker starts with no flags (all off) and no
  // emulator secrets, and a trigger that fires mid-wipe finds no package.json.
  [
    'nx',
    'build',
    'functions',
    '--configuration=development',
    '--watch',
    '--deleteOutputPath=false',
  ],
  ['nx', 'serve', 'web', '--host', '0.0.0.0', '--allowedHosts'],
];

const procs = CHILDREN.map((args) =>
  spawn('pnpm', args, { stdio: 'inherit', shell: false }),
);

let stopping = false;
function shutdown(signal, code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of procs) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill(signal);
    }
  }
  process.exitCode = code;
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => shutdown(signal, 0));
}

for (const child of procs) {
  child.on('exit', (code, signal) => {
    if (stopping) return;
    shutdown(signal ?? 'SIGTERM', code ?? 0);
  });
}
