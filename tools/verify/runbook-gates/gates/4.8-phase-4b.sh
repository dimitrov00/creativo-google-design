FAILED=0
command -v gate >/dev/null 2>&1 || { echo 'ERROR the §4.0 preamble is not loaded'; FAILED=1; }
# History lives in docs/** only. CLAUDE.md/AGENTS.md name the deleted libs in their REMOVED
# sentences (reviewed at the end, not gated).
HISTORY=(':!docs/**' ':!CLAUDE.md' ':!AGENTS.md')
# 1. The legacy libraries are gone.
[ ! -e libs/application ] && [ ! -e libs/domain ] \
  && echo 'ok    4b · the legacy libraries are gone' || { echo 'FAIL  4b · the legacy libraries are gone'; FAILED=1; }
# 2. No legacy alias anywhere: code, specs, tsconfigs, eslint configs, rules, mjs, json, .nxignore.
gate '4b · legacy aliases' -E '@creativo/(application|domain)/' -- . "${HISTORY[@]}"
# 3. No legacy path, kernel or relative project reference — comments included (4B-9).
gate '4b · legacy paths' -E 'libs/(application|domain)([^A-Za-z0-9_-]|$)|domain/kernel|"(\.\./)+(application|domain)/[a-z-]+/' \
  -- . "${HISTORY[@]}"
# 3b. The same paths cited WITHOUT the libs/ prefix (added 2026-10-23, OQ 12). On the tree before
#     R1 it lists exactly booking-flow.system.ts:266, busy.system.ts:87, booking-cart.system.ts:310,
#     busy.system.spec.ts:39 — the known-bad run.
gate '4b · legacy paths without libs/' -E '(^|[^A-Za-z0-9_@-])(application/(accounts|booking|catalog|engagement|governance|identity|notifications|shared)|domain/(accounts|catalog|engagement|governance|identity|kernel|models|notifications|scheduling))([^A-Za-z0-9_-]|$)' \
  -- . "${HISTORY[@]}"
# 3c. No code promises a Phase 4 deletion any more (added 2026-10-23). "until Phase 4a/4b" (past
#     tense) is allowed. Before R5 it lists exactly visit-ecs.shim.ts:28 — the known-bad run.
gate '4b · no promise of a Phase 4 deletion' -E '\(Phase 4\)|until Phase 4([^ab]|$)|Phase 4 deletes' -- apps libs tools
# 4. The tag is retired.
gate '4b · type:application' -F 'type:application' -- . "${HISTORY[@]}"
# 5. No luxon / dinero: no import (the lint bans keep their names as retired guards), no
#    dependency, no lockfile entry.
gate '4b · luxon/dinero imports' -E "(from |import\(|require\()'(luxon|dinero\.js)'" -- apps libs tools
gate '4b · luxon/dinero in the lockfile' -iE 'luxon|dinero' -- pnpm-lock.yaml
node -e '
  const p = require(process.cwd() + "/package.json");
  const all = { ...p.dependencies, ...p.devDependencies, ...p.optionalDependencies, ...p.peerDependencies };
  const bad = ["luxon", "@types/luxon", "dinero.js"].filter((n) => Object.hasOwn(all, n));
  for (const n of bad) console.log("package.json: " + n);
  process.exit(bad.length ? 1 : 0);
' && echo 'ok    4b · package.json lists no luxon/dinero' || { echo 'FAIL  4b · package.json lists no luxon/dinero'; FAILED=1; }
# 6. The { code } arm and translateFunctionsError are gone (CodedError's type keeps multi-line
#    calls honest; this catches the one-line ones and the retired names).
gate '4b · translateFunctionsError' -wE 'translateFunctionsError|FunctionsErrorDetails|UNKNOWN_ERROR_KEY' -- apps libs tools
gate '4b · the i18n lib off firebase and the code arm' -E "firebase/functions|readonly code: string" -- libs/infrastructure/i18n/src
gate '4b · { code } arguments' -E 'translateCodedError\([^)]*\{[[:space:]]*code[[:space:]]*[:,}]' -- apps libs
# 6b. No legacy-dotted error or log payload (added 2026-10-23). The prefixes are the legacy wire
#     domains; journal codes (`points.rule`, `tier.changed`, …) and the synthetic `x.y` are not
#     matched. Before R2 it lists exactly R2's eight lines — the known-bad run.
gate '4b · legacy-dotted error payloads' \
  -E "code: '(booking|identity|accounts|scheduling|time|money|catalog|engagement|governance|phone)\.[a-z_.]+'" \
  -- apps libs tools
# 6c. No feature-level alias of a dictionary member (added 2026-10-23, R7, OQ 14). Word-bounded
#     (-w): the successor values ACCOUNTS_UPLOAD_AVATAR_UPLOAD_FAILED / …_REMOVE_FAILED contain the
#     alias names as substrings. On e2d7a8f it lists 15 lines — the known-bad run.
gate '4b · feature-level dictionary aliases' -wE 'PROFILE_WRITE_FAILED|AVATAR_(UPLOAD|REMOVE)_FAILED' -- apps libs
# 7. No dotted errors key in either catalogue, and no reader of one.
node -e '
  let bad = 0;
  for (const lang of ["en", "bg"]) {
    const { errors } = require(process.cwd() + `/libs/infrastructure/i18n/src/assets/i18n/${lang}.json`);
    for (const key of Object.keys(errors)) if (!/^[A-Z]/.test(key)) { console.log(`${lang}.json errors.${key}`); bad++; }
  }
  process.exit(bad ? 1 : 0);
' && echo 'ok    4b · no dotted errors key' || { echo 'FAIL  4b · no dotted errors key'; FAILED=1; }
# The leading class keeps file names (`booking.error.ts`, `*.errors.ts`) out. On e2d7a8f it
# listed exactly the 13 sites the 4b packages rewrote (comments included) — the known-bad run.
gate '4b · dotted errors reads' -E "(^|[^A-Za-z0-9_.-])errors\.[a-z][A-Za-z_]*[.'\"\`]" -- apps libs ':!**/*.md'
gate '4b · retired dotted constants' -F -e "'accounts.upload_avatar" -e "'accounts.remove_avatar" \
  -e "'accounts.update_profile" -e "'identifier_missing'" -e "'booking.gateway.failed'" -e 'identity.phone.' \
  -e "'booking.transition.seat_resolved'" \
  -e 'identity.identifier.invalid' -e 'identity.birth_date.invalid' -e 'identity.otp_code.invalid' \
  -e 'booking.reschedule.carried_seat_unplaceable' -- apps libs \
  ':!libs/domains/src/contracts/errors/legacy-wire-successors.spec.ts' \
  ':!libs/domains/src/contracts/errors/pipeline.error.spec.ts'   # wire ledger labels (legacy code → successor), no i18n read
gate "4b · the generic 'unknown' constant" -E "= 'unknown';" -- libs/features libs/infrastructure
gate "4b · 'repository_failure' as an i18n code" -F "code: 'repository_failure'" -- apps libs
# 8. The graph: no project rooted under the legacy trees, so no functions → legacy edge.
GRAPH4B="${TMPDIR:-/tmp}/phase-4b-graph.json"
if pnpm nx graph --file="$GRAPH4B" >/dev/null 2>&1 && node -e '
  const { nodes } = require(process.argv[1]).graph;
  const legacy = Object.keys(nodes).filter((n) => /^libs\/(application|domain)\//.test(nodes[n].data.root));
  for (const n of legacy) console.log(`nx graph: ${n}`);
  process.exit(legacy.length ? 1 : 0);
' "$GRAPH4B"; then echo 'ok    4b · no legacy project in the graph'; else echo 'FAIL  4b · no legacy project in the graph'; FAILED=1; fi
# 9. The root config carries the port/adapter blocks and the token guard (4B-7). Probe paths
#    need not exist; an infrastructure path proves the ROOT installs it (no project block there).
#    The icons probe runs FROM its project (ESLint 9's lookup resolves only the cwd's config; the
#    Nx executor runs from the workspace root with the project's config as overrideConfigFile — the
#    same nested file) and proves no nested config cancels the root blocks: libs/ui/foundations/icons
#    turns the rule off on its other .ts files. It FAILS before R8 — the known-bad run. A probe is
#    `<cwd>|<file relative to it>`; severity 0 ('off' keeping stale options — measured: the icons
#    probe keeps `ClassDeclaration` at severity 0) is a FAIL. NOT `pnpm exec`: it runs from the
#    workspace root whatever the cwd, so the nested config would never load.
ROOT4B="$PWD"
for probe in '.|libs/infrastructure/browser/src/runtime/probe.adapter.ts' '.|libs/features/probe/src/lib/probe.port.ts' \
  'libs/ui/foundations|icons/probe.data.ts'; do
  dir="${probe%%|*}"; file="${probe#*|}"
  if (cd "$dir" && node "$ROOT4B/node_modules/eslint/bin/eslint.js" --print-config "$file" 2>/dev/null) | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const rules = JSON.parse(s).rules ?? {};
      const entry = rules["no-restricted-syntax"] ?? [];
      const on = entry[0] === 2 || entry[0] === "error";
      const syntax = JSON.stringify(entry);
      const ok = on && syntax.includes("InjectionToken") && syntax.includes("ClassDeclaration");
      const port = !process.argv[1].endsWith(".port.ts") || JSON.stringify(rules["creativo/no-sliced-ports"] ?? []).includes("anyType");
      process.exit(ok && port ? 0 : 1);
    });' "$file"; then echo "ok    4b · root ECS blocks on $dir/$file"; else echo "FAIL  4b · root ECS blocks on $dir/$file"; FAILED=1; fi
done
grep -q 'ECS_ROOT_SUFFIXES' eslint.config.mjs tools/lint-rules/*.mjs \
  && { echo 'FAIL  4b · ECS_ROOT_SUFFIXES retired'; FAILED=1; } || echo 'ok    4b · ECS_ROOT_SUFFIXES retired'
# 10. The constitution mirror.
cmp -s CLAUDE.md AGENTS.md && echo 'ok    4b · CLAUDE.md = AGENTS.md' || { echo 'FAIL  4b · CLAUDE.md = AGENTS.md'; FAILED=1; }
review '4b · the constitution names the deleted libs only as removed' -nE 'libs/(application|domain)|Phase 4 deletes|until Phase 4' -- CLAUDE.md AGENTS.md
# 11. firestore.rules is a test input of the projects whose specs parse it (moved from the deleted
#     domain-accounts) — otherwise a rules-only change serves the parity specs from cache.
for proj in domains functions; do
  if pnpm nx show project "$proj" --json 2>/dev/null | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const t = JSON.parse(s).targets ?? {};
      process.exit(JSON.stringify(t.test?.inputs ?? []).includes("{workspaceRoot}/firestore.rules") ? 0 : 1);
    });'; then echo "ok    4b · firestore.rules is a $proj test input"; else echo "FAIL  4b · firestore.rules is a $proj test input"; FAILED=1; fi
done
# 12. The design-research specs that still link the deleted trees carry the deletion banner (4B-10).
review '4b · design-research files citing the deleted trees (each must carry the banner)' -lE 'libs/(application|domain)' -- docs/design-research
[ "$FAILED" = 0 ] && echo 'phase-4b gate: PASS' || echo 'phase-4b gate: FAIL'
