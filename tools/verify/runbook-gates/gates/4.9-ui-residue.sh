FAILED=0
command -v gate >/dev/null 2>&1 || { echo 'ERROR the §4.0 preamble is not loaded'; FAILED=1; }
# NO `\b` (git 2.45's ERE on macOS never matches it); production code only — specs, `testing/`
# and prose name the retired words on purpose.
PROD49=(':!**/*.spec.ts' ':!**/testing/**' ':!**/*.md')
# 1. The visit shim is gone (known-bad: the file exists).
[ ! -e libs/features/visit-browser/src/lib/visit-ecs.shim.ts ] \
  && echo 'ok    ui · the visit shim is gone' || { echo 'FAIL  ui · the visit shim is gone'; FAILED=1; }
# 2. No legacy translation table or shim file in the UI layer (known-bad: the shim's five tables,
#    client-query.ts's two, GRID_EVENT_OF, COUPON_OCCASION_OF — 20 lines).
gate 'ui · no legacy tables' -E "LEGACY_[A-Z_]+|(^|[^A-Za-z0-9_])[A-Z][A-Z_]*_OF = \{" -- \
  libs/features libs/ui apps/web/src ':!**/*.md'
gate 'ui · no shim files' -E "." -- 'libs/features/**/*.shim.ts' 'libs/ui/**/*.shim.ts'
# 3. No zone literal in feature production code but the static landing content (§4.7's shim
#    exemption went with the shim).
gate 'ui · zone literal' -F "'Europe/Sofia'" -- 'libs/features/**/*.ts' ':!**/*.spec.ts' ':!**/testing/**' \
  ':!libs/features/public-home/src/lib/content/landing-content.ts'
# 4. No kind/status key in a production object literal of features/ui (the rule covers type
#    signatures; this covers untyped literals and a bare-literal PARAMETER such as the retired
#    `openCreate(kind: 'booking' | 'block')`). client-loyalty.ts: PLACEHOLDER_HEIGHTS.status is a
#    CSS height key, not a discriminator. libs/ui/foundations/icons is no longer exempt: the manifest's asset
#    discriminator is `iconAsset` since schema 2 (pass D, DEP-16; its README is prose, outside
#    PROD49).
gate 'ui · kind/status literal keys' -E "(^|[^A-Za-z_.])(kind|status)[[:space:]]*:[[:space:]]*'" -- \
  libs/features libs/ui apps/web/src "${PROD49[@]}" \
  ':!libs/features/customer-record/src/lib/client-loyalty/client-loyalty.ts'
# 5. The four rules, on under BOTH basePaths. The `@nx/eslint:lint` executor chdirs to the
#    workspace root and hands ESLint the project's config as `overrideConfigFile` (base = the
#    workspace root); directory lookup (an IDE, eslint run inside a project) loads the same file
#    with base = the project dir. A root-only probe sees one of the two. NOT `pnpm exec eslint`
#    from a project dir: pnpm runs it from the workspace root whatever the cwd (measured), so the
#    lookup half would never run — the eslint bin through node, as §4.8 gate 9.
ROOT49="$PWD"
RULES49='creativo/no-undecorated-class creativo/no-ambient-clock creativo/no-generic-discriminator creativo/no-hand-built-load-slice'
# 5a. --print-config: each rule at severity 2 with its `include` option, both ways; the icons
#     MANIFEST probe shows no-generic-discriminator at 2 with NO `allowIn` naming the manifest
#     (pass D, DEP-16: schema 2's `iconAsset` — the manifest is checked like every UI file).
#     A probe is `<project dir>|<file relative to it>`; the file need not exist.
for probe in 'libs/features/visit-browser|src/lib/probe.ts' 'libs/ui/components/selection-and-input|text-editors/probe.ts' \
  'apps/showcase|src/app/probe.ts' 'apps/web|src/app/probe.ts' 'libs/ui/foundations|icons/manifest/icon-manifest.ts'; do
  dir="${probe%%|*}"; file="${probe#*|}"
  for base in executor lookup; do
    if [ "$base" = executor ]; then
      config=$(node --input-type=module -e '
        import { ESLint } from "eslint";
        const [dir, file] = process.argv.slice(1);
        const eslint = new ESLint({ cwd: process.cwd(), overrideConfigFile: `${dir}/eslint.config.mjs` });
        console.log(JSON.stringify(await eslint.calculateConfigForFile(`${dir}/${file}`)));' "$dir" "$file" 2>/dev/null)
    else
      config=$(cd "$dir" && node "$ROOT49/node_modules/eslint/bin/eslint.js" --print-config "$file" 2>/dev/null)
    fi
    if printf '%s' "$config" | node -e '
      let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
        const rules = JSON.parse(s || "{}").rules ?? {};
        const manifest = process.argv[1].includes("/manifest/");
        const on = process.argv[2].split(" ").every((id) => {
          const entry = rules[id] ?? [];
          return (entry[0] === 2 || entry[0] === "error") && Array.isArray(entry[1]?.include);
        });
        const checked = !manifest || !JSON.stringify(rules["creativo/no-generic-discriminator"]?.[1]?.allowIn ?? [])
          .includes("/libs/ui/foundations/icons/manifest/");
        process.exit(on && checked ? 0 : 1);
      });' "$file" "$RULES49"; then echo "ok    ui · the four rules on $dir/$file ($base)"; else echo "FAIL  ui · the four rules on $dir/$file ($base)"; FAILED=1; fi
  done
done
# 5b. The icon manifest carries no generic discriminator (DEP-16: `iconAsset`, schema 2) — the rule,
#     ON there since pass D, reports nothing in it, from the root and from libs/ui/foundations/icons.
for base in executor lookup; do
  if [ "$base" = executor ]; then
    hits=$(node --input-type=module -e '
      import { ESLint } from "eslint";
      const eslint = new ESLint({ cwd: process.cwd(), overrideConfigFile: "libs/ui/foundations/eslint.config.mjs" });
      const [r] = await eslint.lintFiles(["libs/ui/foundations/icons/manifest/icon-manifest.ts"]);
      console.log(r.messages.filter((m) => m.ruleId === "creativo/no-generic-discriminator").length);' 2>/dev/null)
  else
    hits=$(cd libs/ui/foundations && node "$ROOT49/node_modules/eslint/bin/eslint.js" -f json icons/manifest/icon-manifest.ts 2>/dev/null \
      | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>console.log(JSON.parse(s)[0].messages.filter((m)=>m.ruleId==="creativo/no-generic-discriminator").length))')
  fi
  [ "$hits" = 0 ] && echo "ok    ui · the icon manifest carries no generic discriminator ($base)" || { echo "FAIL  ui · the icon manifest carries no generic discriminator ($base)"; FAILED=1; }
done
# 5c. The canary: one class, one Date.now(), one `kind:` signature and one hand-built load slice in
#     a temporary file, flagged EXACTLY four times by `pnpm nx lint <project>` (the executor) and by eslint run
#     inside the project dir (lookup), in a feature, a ui lib, the showcase and the web app. Each
#     canary is deleted right after its two runs (interrupted, `git status` shows the one left).
CANARY49='export class Canary {}
export const canaryNow = Date.now();
export type CanaryState = { kind: "CANARY" };
export const canarySlice = { loadState: LoadState.Loading };'
for probe in 'visit-browser|libs/features/visit-browser|src/lib' 'ui-selection-and-input|libs/ui/components/selection-and-input|text-editors' \
  'showcase|apps/showcase|src/app' 'web|apps/web|src/app'; do
  project="${probe%%|*}"; rest="${probe#*|}"; dir="${rest%%|*}"; sub="${rest#*|}"
  canary="$dir/$sub/__canary__.ts"
  printf '%s\n' "$CANARY49" > "$canary"
  # The executor joins `output-file` onto the workspace root: a root-relative path in the ignored tmp/.
  report="tmp/ui-residue-canary-$project.json"; mkdir -p tmp; rm -f "$report"
  pnpm nx lint "$project" --skip-nx-cache --output-style=static --format=json --output-file="$report" >/dev/null 2>&1
  viaNx=$(node -e '
    const fs = require("fs"); const [report, ids] = process.argv.slice(1);
    const results = fs.existsSync(report) ? JSON.parse(fs.readFileSync(report, "utf8")) : [];
    console.log(results.filter((r) => r.filePath.endsWith("/__canary__.ts"))
      .flatMap((r) => r.messages).filter((m) => ids.split(" ").includes(m.ruleId)).length);' "$report" "$RULES49")
  viaLookup=$(cd "$dir" && node "$ROOT49/node_modules/eslint/bin/eslint.js" "$sub/__canary__.ts" 2>&1 \
    | grep -cE 'creativo/no-(undecorated-class|ambient-clock|generic-discriminator|hand-built-load-slice)')
  rm -f "$canary" "$report"
  [ "$viaNx" = 4 ] && [ "$viaLookup" = 4 ] && echo "ok    ui · canary flagged 4× in $dir (nx $viaNx, lookup $viaLookup)" \
    || { echo "FAIL  ui · canary flagged 4× in $dir (nx $viaNx, lookup $viaLookup)"; FAILED=1; }
done
# 6. No bare legacy visit word compared in the visits lib or its readers (known-bad: 34 lines).
gate 'ui · no legacy visit literals' -E "(outcome|grain|perspective|filter)\(?\)?[[:space:]]*[!=]==[[:space:]]*'(open|worked|no_show|cancelled|month|year|client|staff|all|upcoming|completed)'" -- \
  libs/features "${PROD49[@]}"
# 6b. No domains discount source or photo origin worded back to a lower-case word and compared or
#     built as one (the review's two translation layers beside the shim: VisitEditorDiscount.source,
#     VisitEditorPhoto.origin — §1.5). Known-bad on 474e771: 19 lines in staff-visit-editor.ts/.html.
gate 'ui · no worded discount source or photo origin' -E "(source|origin)\(?\)?[[:space:]]*[!=]==[[:space:]]*'(grant|code|manual|shot|library)'|(source|origin):[[:space:]]*'(grant|code|manual|shot|library)'" -- \
  libs/features libs/ui apps/web/src apps/showcase/src "${PROD49[@]}"
# 7. No bare SCREAMING tag compared or cased — every dictionary is compared against its member
#    (UR-4); a DOM tagName check is not a tag. Known-bad on c77e932: 0 — the two raw hits,
#    staff-visit-editor.ts:3273 and medal.ts:207, are tagName lines; its proof is the canary
#    `state() === 'LOADING'`, which must FAIL it.
gate 'ui · no bare SCREAMING tag comparisons' -E -e "([!=]==[[:space:]]*|@case \()'[A-Z][A-Z_]{2,}'" --and --not -e "tagName" -- \
  libs/features libs/ui apps/web/src apps/showcase/src "${PROD49[@]}"
# 8. No bare load-state word compared (UR-2: the one LoadState/PagingState vocabulary), outside
#    the DS state signals UR-13 b leaves (the camera capture, the editor's cameraState/codeState).
#    Known-bad on c77e932: 33 lines.
gate 'ui · no bare load-state words' -E -e "[!=]==[[:space:]]*'(loading|failed|ready|error|empty|idle)'" --and --not -e "cameraState|codeState" -- \
  libs/features libs/ui apps/web/src apps/showcase/src "${PROD49[@]}" \
  ':!libs/ui/inputs/camera/**'
[ "$FAILED" = 0 ] && echo 'ui residue gate: PASS' || echo 'ui residue gate: FAIL'
