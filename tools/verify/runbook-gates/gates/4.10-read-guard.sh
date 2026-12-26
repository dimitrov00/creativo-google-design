FAILED=0
command -v gate >/dev/null 2>&1 || { echo 'ERROR the §4.0 preamble is not loaded'; FAILED=1; }
# NO `\b` (git 2.45's ERE on macOS never matches it); production code only — specs, `testing/` and
# `test-support/` hold the two registries on purpose, and prose names them.
PROD410=(':!**/*.spec.ts' ':!**/*.spec.mjs' ':!**/testing/**' ':!**/test-support/**' ':!*.md')
COMMENT410='^[[:space:]]*(//|/?\*)'
# 1. Neither registry name is code outside the test support — declared, imported, passed or read
#    (known-bad on 1322b782: 20 lines in 8 files).
gate 'or-33 · UNGUARDED / unguarded outside the test support' \
  -E -e '(^|[^A-Za-z0-9_$])(UNGUARDED|unguarded)([^A-Za-z0-9_$]|$)' --and --not -e "$COMMENT410" -- \
  apps libs tools "${PROD410[@]}"
# 2. The systems tier has no `unguarded` member — specs included (known-bad: 8 lines in 6 files).
gate 'or-33 · no StoredDocumentSystem.unguarded' -F 'StoredDocumentSystem.unguarded' -- apps libs tools ':!*.md'
# 3. No defaulted registry, guard or log (known-bad: 15 lines in 8 files). The shared web reads'
#    `= AS_STORED` is the fence itself: it refuses a guarded collection.
gate 'or-33 · no defaulted guard or log' \
  -E -e '(guardOf: StoredGuardOf|guard: ReadGuard|log: Log) =' --and --not -e '= AS_STORED,?$' -- \
  apps libs tools "${PROD410[@]}"
# 3b. No defaulted refusal hook on an adapter's read half (known-bad: firestore-tx.adapter.ts:188).
#     The trigger decoders' report hook (wire/triggers.wire.ts) is not a guard: they guard always.
gate 'or-33 · no defaulted refusal hook in an adapter' -E 'onRefused: \(error: RepositoryError\) => void =' -- \
  'apps/functions/src/adapters/**' 'libs/infrastructure/**' "${PROD410[@]}"
# 4. The ban, on under BOTH base paths on production files and off in the test support: the
#    executor's call (`new ESLint({ cwd: <root>, overrideConfigFile: <project>/eslint.config.mjs })`)
#    and the eslint bin run from inside the project dir (lookup) — as §4.9 gate 5a. A probe is
#    `<project dir>|<file relative to it>|on|off`; the file need not exist.
ROOT410="$PWD"
for probe in 'libs/infrastructure/firebase/firestore|src/lib/probe.ts|on' 'apps/functions|src/adapters/probe.ts|on' \
  'libs/domains|src/systems/probe.system.ts|on' 'tools/seed|probe.mjs|on' \
  'libs/infrastructure/firebase/firestore|src/testing/probe.ts|off' 'libs/domains|src/testing/probe.ts|off' \
  'apps/functions|src/test-support/probe.ts|off' 'apps/functions|src/adapters/probe.spec.ts|off'; do
  dir="${probe%%|*}"; rest="${probe#*|}"; file="${rest%%|*}"; want="${rest#*|}"
  for base in executor lookup; do
    if [ "$base" = executor ]; then
      config=$(node --input-type=module -e '
        import { ESLint } from "eslint";
        const [dir, file] = process.argv.slice(1);
        const eslint = new ESLint({ cwd: process.cwd(), overrideConfigFile: `${dir}/eslint.config.mjs` });
        console.log(JSON.stringify(await eslint.calculateConfigForFile(`${dir}/${file}`)));' "$dir" "$file" 2>/dev/null)
    else
      config=$(cd "$dir" && node "$ROOT410/node_modules/eslint/bin/eslint.js" --print-config "$file" 2>/dev/null)
    fi
    if printf '%s' "$config" | node -e '
      let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
        const entry = (JSON.parse(s || "{}").rules ?? {})["id-denylist"] ?? [0];
        const on = (entry[0] === 2 || entry[0] === "error") && entry.includes("UNGUARDED") && entry.includes("unguarded");
        process.exit(on === (process.argv[1] === "on") ? 0 : 1);
      });' "$want"; then echo "ok    or-33 · the name ban $want on $dir/$file ($base)"; else echo "FAIL  or-33 · the name ban $want on $dir/$file ($base)"; FAILED=1; fi
  done
done
[ "$FAILED" = 0 ] && echo 'or-33 gate: PASS' || echo 'or-33 gate: FAIL'
