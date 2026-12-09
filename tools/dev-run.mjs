/**
 * Run the Cloud Functions watch build alongside the Angular dev server inside
 * `pnpm dev` (`firebase emulators:exec`), forwarding signals and exiting cleanly
 * when either child stops.
 */
import { spawn } from 'node:child_process';

const CHILDREN = [
  ['nx', 'build', 'functions', '--configuration=development', '--watch'],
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
