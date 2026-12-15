/**
 * The template census of contextual styling (docs/designs/contextual-styling.md
 * § 6.1): every `uiButton` and every `ui-label` in the product's templates,
 * where it stands and the look it takes there; then every other element
 * that reads where it stands (`CONTEXTUAL_ELEMENTS`: the badge, the avatar,
 * the progress view, the section header, and the fields, toggles, pickers
 * and menu), the same way.
 *
 *   node tools/ui-index/contexts-census.mjs            a summary and the lists
 *   node tools/ui-index/contexts-census.mjs --json     every button, every
 *       label and every other contextual element, as JSON
 *       (`{ buttons, labels, elements }`)
 *   node tools/ui-index/contexts-census.mjs --showcase also the showcase's
 *       demos (`apps/showcase/src`)
 *   node tools/ui-index/contexts-census.mjs --before   also the look each
 *       button drew before `automatic` was the default (a filled regular
 *       capsule, the accent, `uiOnMedia` by hand), and the buttons whose look
 *       the flip changes: each is covered by the table or pinned; and the
 *       other elements whose look their table changes (what each drew before
 *       it read where it stands: its input or its old default, `uiOnMedia`
 *       by hand)
 *
 * It parses every component template of `apps/web/src`, `libs/features` and
 * `libs/ui` with `@angular/compiler` and walks it with the model the
 * `creativo/contextual-defaults` lint uses (`tools/lint-rules/ui-contexts.mjs`).
 * Unlike the lint it follows a component's host across templates: a button
 * at the root of a feature component's template stands wherever that
 * component's host is written, so it is resolved in every one of those
 * places (a component written nowhere, a routed page, stands in content).
 *
 * The lists, for review:
 * - **redundant**: a style input that equals the look the button resolves
 *   everywhere it stands (the lint's autofix deletes those it can see);
 * - **differs**: a style input that differs from the resolved look somewhere
 *   (a deliberate one-off, or a look the table should learn);
 * - **bound**: a style input set by a binding, resolved at run time;
 * - **labels**: every `ui-label`, the style it shows where it stands, and a
 *   `uiLabelStyle` it writes that its place already gives (redundant).
 * - per other element, the same three lists, and for a switch or a picker
 *   the uses where it is **not drawn** (a switch in a menu, a picker in a
 *   tab bar) with what stands there instead.
 */
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  BUTTON_STYLE_INPUTS,
  CONTENT_FRAME,
  ELEMENT_CONTEXTS,
  buttonInputsOf,
  containerValues,
  contextualElementOf,
  distinct,
  elementInputsOf,
  elementLookBefore,
  isLabel,
  labelStyleRedundant,
  loadButtonContext,
  loadLabelContext,
  misplacedContexts,
  redundantElementInputs,
  redundantInputs,
  resolveElementEverywhere,
  resolveLabelEverywhere,
  resolveEverywhere,
  valueOf,
  walkTemplate,
} from '../lint-rules/ui-contexts.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = new Set(process.argv.slice(2));
const SOURCES = [
  'apps/web/src',
  'libs/features',
  'libs/ui',
  ...(args.has('--showcase') ? ['apps/showcase/src'] : []),
];

const require = createRequire(join(ROOT, 'package.json'));
const ts = require('typescript');
// The workspace's own `@angular/compiler`, resolved above — not user input.
// eslint-disable-next-line no-unsanitized/method
const compiler = await import(
  pathToFileURL(require.resolve('@angular/compiler')).href
);

/** Every component of the sources: its selector and its template. */
function components() {
  const files = execSync(
    `git ls-files ${SOURCES.map((s) => `'${s}/**/*.ts'`).join(' ')}`,
    { cwd: ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .filter((file) => file && !/\.(spec|type-spec)\.ts$/.test(file));
  const found = [];
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    if (!source.includes('@Component')) continue;
    const tree = ts.createSourceFile(
      file,
      source,
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node) => {
      if (
        ts.isDecorator(node) &&
        ts.isCallExpression(node.expression) &&
        node.expression.expression.getText(tree) === 'Component'
      ) {
        const options = node.expression.arguments[0];
        if (options && ts.isObjectLiteralExpression(options)) {
          found.push(componentOf(file, source, tree, options));
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  return found.filter((component) => component.text !== null);
}

const literalText = (node) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    ? node.text
    : null;

function componentOf(file, source, tree, options) {
  const property = (name) =>
    options.properties.find(
      (p) => ts.isPropertyAssignment(p) && p.name.getText(tree) === name,
    )?.initializer;
  const selector = literalText(property('selector'));
  const inline = property('template');
  const url = literalText(property('templateUrl'));
  if (inline && literalText(inline) !== null) {
    return {
      file,
      selector,
      text: literalText(inline),
      full: source,
      // Where the template's first character sits in the file.
      offset: inline.getStart(tree) + 1,
    };
  }
  if (url !== null) {
    const path = join(dirname(file), url);
    const text = readFileSync(join(ROOT, path), 'utf8');
    return { file: path, selector, text, full: text, offset: 0 };
  }
  return { file, selector, text: null };
}

const lineOf = (component, offset) =>
  component.full.slice(0, component.offset + offset).split('\n').length;

/** A matcher of every component's selector. */
function matcherOf(all) {
  const matcher = new compiler.SelectorMatcher();
  for (const component of all) {
    if (component.selector === null) continue;
    matcher.addSelectables(
      compiler.CssSelector.parse(component.selector),
      component,
    );
  }
  return matcher;
}

/** The components an element's own tag and attributes select. */
function matches(matcher, element) {
  const selector = new compiler.CssSelector();
  selector.setElement(element.name);
  for (const attribute of element.attributes) {
    if (attribute.name === 'class') {
      for (const name of attribute.value.split(/\s+/).filter(Boolean)) {
        selector.addClassName(name);
      }
    } else {
      selector.addAttribute(attribute.name, attribute.value);
    }
  }
  for (const input of element.inputs) {
    // `[name]` selects `[name]`; `[attr.x]`, `[class.x]` and `[style.x]` do not.
    if (input.type === 0) selector.addAttribute(input.name, '');
  }
  const found = [];
  matcher.match(selector, (_, component) => found.push(component));
  return found;
}

const keyOfFrame = (frame) => JSON.stringify([frame.environments, frame.outer]);

/**
 * Walks every template from where its component's host stands, until no
 * component gains a place: a component's frames are those of every element
 * that selects it (through the container it is, when it is one), or plain
 * content when nothing does.
 */
function census() {
  const all = components();
  const matcher = matcherOf(all);
  const parsed = new Map(
    all.map((component) => [
      component,
      compiler.parseTemplate(component.text, component.file, {
        preserveWhitespaces: false,
      }).nodes,
    ]),
  );
  const framesOf = new Map(all.map((component) => [component, new Map()]));
  const button = loadButtonContext(ROOT);
  const label = loadLabelContext(ROOT);

  const pass = (record) => {
    let grew = false;
    const usages = new Map(all.map((component) => [component, new Map()]));
    for (const component of all) {
      const known = [...framesOf.get(component).values()];
      const frames = known.length === 0 ? [CONTENT_FRAME] : known;
      for (const frame of frames) {
        walkTemplate(parsed.get(component), frame, (element, place) => {
          for (const host of matches(matcher, element)) {
            const own =
              containerValues(element) === null
                ? { environments: place.standing, outer: place.outer }
                : { environments: place.environments, outer: place.standing };
            usages.get(host).set(keyOfFrame(own), own);
          }
          if (
            record &&
            (contextualElementOf(element) !== null || isLabel(element))
          ) {
            record(component, element, place);
          }
        });
      }
    }
    for (const component of all) {
      const frames = framesOf.get(component);
      for (const [key, frame] of usages.get(component)) {
        if (!frames.has(key)) {
          frames.set(key, frame);
          grew = true;
        }
      }
    }
    return grew;
  };
  for (let round = 0; round < 12 && pass(null); round++);

  const found = new Map();
  pass((component, element, place) => {
    const at = `${relative(ROOT, join(ROOT, component.file))}:${lineOf(
      component,
      element.startSourceSpan.start.offset,
    )}`;
    const entry = found.get(at) ?? {
      at,
      component,
      element,
      name: isLabel(element) ? 'label' : contextualElementOf(element),
      environments: [],
    };
    entry.environments.push(...place.standing);
    found.set(at, entry);
  });

  const entries = [...found.values()];
  return {
    buttons: entries
      .filter((entry) => entry.name === 'button')
      .map((entry) => describe(button, entry, distinct(entry.environments))),
    labels: entries
      .filter((entry) => entry.name === 'label')
      .map((entry) =>
        describeLabel(label, entry, distinct(entry.environments)),
      ),
    elements: entries
      .filter((entry) => entry.name in ELEMENT_CONTEXTS)
      .map((entry) => describeElement(entry, distinct(entry.environments))),
  };
}

/** A look as one line: its values, in the order the resolver gives them. */
const resolvedText = (look) =>
  Object.entries(look)
    .filter(([key, value]) => key !== 'onMedia' || value)
    .map(([key, value]) => (key === 'onMedia' ? 'onMedia' : String(value)))
    .join(' ');

/** A static value as the template wrote it, `bound` for a binding of the
 *  literal `true`, or null. */
function flagOf(element, name) {
  const value = valueOf(element, name);
  if (value === null) return null;
  if (!value.bound) return [value.value !== 'false'];
  return value.input.value?.source?.trim() === 'true' ? [true] : [false, true];
}

/**
 * What an element drew before it read where it stands: each look input as
 * written, or the element's old default; on media only by its own
 * `uiOnMedia`. One look per value a bound `uiOnMedia` can take; null when a
 * look input is bound.
 */
function beforeOf(entry) {
  const { element, name } = entry;
  const spec = ELEMENT_CONTEXTS[name];
  if (spec.table === undefined) return null;
  if (spec.before !== undefined) {
    // A field, a toggle, a picker or a menu (Phase 6): its written inputs
    // over its old defaults.
    const look = elementLookBefore(name, element);
    return look === null ? null : [resolvedText(look)];
  }
  const written = (input) => {
    const value = valueOf(element, input);
    if (value === null) return undefined;
    return value.bound ? null : value.value;
  };
  const media = flagOf(element, 'uiOnMedia') ?? [false];
  const looks = (look) =>
    Object.values(look).includes(null)
      ? null
      : media.map((onMedia) => resolvedText({ ...look, onMedia }));
  if (name === 'badge') {
    // The corner count was written out in full, accent and increased.
    if (valueOf(element, 'uiCorner') !== null) {
      return looks({ prominence: 'increased', tone: 'accent' });
    }
    return looks({
      prominence: written('uiProminence') ?? 'standard',
      tone: written('uiTone') ?? 'neutral',
    });
  }
  if (name === 'avatar') {
    const display = written('uiDisplaySize');
    return looks({
      size: display ?? written('uiControlSize') ?? 'regular',
    });
  }
  if (name === 'progressView') {
    return looks({ controlSize: written('uiControlSize') ?? 'regular' });
  }
  const prominence = written('uiHeaderProminence');
  return prominence === null
    ? null
    : media.map((onMedia) =>
        resolvedText({ headerProminence: prominence ?? null, onMedia }),
      );
}

/** One contextual element: where it stands, what it writes, what it
 *  resolves to, and what it drew before. */
function describeElement(entry, environments) {
  const { element, name } = entry;
  const written = elementInputsOf(name, element);
  const spec = ELEMENT_CONTEXTS[name];
  const inputs = Object.keys(spec.inputs ?? {});
  const looks = resolveElementEverywhere(
    ROOT,
    name,
    element,
    environments,
    written,
  );
  const redundant = redundantElementInputs(
    ROOT,
    name,
    element,
    environments,
    written,
  );
  const differs =
    looks === null
      ? []
      : inputs.filter((input) => {
          const value = written[input];
          if (value === null || value.bound || redundant.includes(input)) {
            return false;
          }
          const without = resolveElementEverywhere(
            ROOT,
            name,
            element,
            environments,
            written,
            new Set([input]),
          );
          return (
            without !== null &&
            without.some(
              (look, index) =>
                JSON.stringify(look) !== JSON.stringify(looks[index]),
            )
          );
        });
  return {
    at: entry.at,
    element: name,
    contexts: [...new Set(environments.map((e) => e.context))],
    media: environments.some((e) => e.backdrop === 'media'),
    written: Object.fromEntries(
      inputs
        .filter((input) => written[input] !== null)
        .map((input) => [
          input,
          written[input].bound ? '(bound)' : written[input].value,
        ]),
    ),
    resolved: looks === null ? null : [...new Set(looks.map(resolvedText))],
    before: beforeOf(entry),
    redundant,
    differs,
    bound: inputs.filter((input) => written[input]?.bound),
    // Where it is not drawn, and what stands there instead (§§ 5.5–5.6).
    misplaced: misplacedContexts(ROOT, name, environments),
  };
}

/** One label: where it stands, what it writes, what it shows there. */
function describeLabel(label, entry, environments) {
  const written = valueOf(entry.element, 'uiLabelStyle');
  const styles = resolveLabelEverywhere(label, environments, written);
  return {
    at: entry.at,
    contexts: [...new Set(environments.map((e) => e.context))],
    written:
      written === null ? null : written.bound ? '(bound)' : written.value,
    resolved: styles === null ? null : [...new Set(styles)],
    redundant: labelStyleRedundant(label, environments, written),
  };
}

const lookText = (look) =>
  [
    look.buttonStyle,
    look.tint === 'neutral' ? 'neutral' : null,
    look.controlSize,
    look.onMedia ? 'onMedia' : null,
  ]
    .filter(Boolean)
    .join(' ');

/** One button: where it stands, what it writes, what it resolves to. */
function describe(button, entry, environments) {
  const { written, primaries } = buttonInputsOf(entry.element);
  // Before Phase 3 the button took `uiOnMedia`; `walkTemplate` already
  // reads the `uiBackdrop` that replaced it.
  const onMedia = valueOf(entry.element, 'uiOnMedia');
  const standing =
    onMedia === null
      ? environments
      : distinct(
          environments.flatMap((environment) =>
            onMedia.bound
              ? [environment, { ...environment, backdrop: 'media' }]
              : [{ ...environment, backdrop: 'media' }],
          ),
        );
  const looks = resolveEverywhere(button, standing, written, primaries);
  const writtenText = Object.fromEntries(
    BUTTON_STYLE_INPUTS.filter((name) => written[name] !== null).map((name) => [
      name,
      written[name].bound ? '(bound)' : written[name].value,
    ]),
  );
  const bound = BUTTON_STYLE_INPUTS.filter((name) => written[name]?.bound);
  const redundant = redundantInputs(button, standing, written, primaries);
  const differs =
    looks === null
      ? []
      : BUTTON_STYLE_INPUTS.filter((name) => {
          const value = written[name];
          if (value === null || value.bound || redundant.includes(name)) {
            return false;
          }
          const field = {
            uiButtonStyle: 'buttonStyle',
            uiControlSize: 'controlSize',
            uiTint: 'tint',
          }[name];
          // What the button would take if this input were not written.
          const without = resolveEverywhere(
            button,
            standing,
            written,
            primaries,
            new Set([name]),
          );
          return (
            without !== null &&
            without.some((look) => look[field] !== value.value)
          );
        });
  return {
    at: entry.at,
    contexts: [...new Set(standing.map((e) => e.context))],
    media: standing.some((e) => e.backdrop === 'media'),
    primary: primaries.includes(true),
    written: writtenText,
    resolved: looks === null ? null : [...new Set(looks.map(lookText))],
    before: beforeFlip(
      written,
      onMedia ?? valueOf(entry.element, 'uiBackdrop'),
    ),
    redundant,
    differs,
    bound,
  };
}

/** The look a button drew before `automatic` was its default. */
function beforeFlip(written, onMedia) {
  const value = (name, fallback) => {
    const v = written[name];
    if (v === null) return [fallback];
    if (v.bound) return null;
    return [v.value];
  };
  const style = value('uiButtonStyle', 'borderedProminent');
  const size = value('uiControlSize', 'regular');
  const tint = value('uiTint', 'accent');
  if (style === null || size === null || tint === null) return null;
  const media =
    onMedia === null
      ? [false]
      : onMedia.bound
        ? [false, true]
        : [
            onMedia.value !== 'false' &&
              onMedia.value !== 'surface' &&
              onMedia.value !== 'material',
          ];
  return media.map((m) =>
    lookText({
      buttonStyle: style[0],
      tint: tint[0],
      controlSize: size[0],
      onMedia: m,
    }),
  );
}

const { buttons: rows, labels, elements } = census();
if (args.has('--json')) {
  console.log(JSON.stringify({ buttons: rows, labels, elements }, null, 2));
} else {
  const inContainer = rows.filter((row) =>
    row.contexts.some((context) => context !== 'content'),
  );
  console.log(
    `${rows.length} uiButton uses; ${inContainer.length} stand in a container.`,
  );
  const byContext = new Map();
  for (const row of rows) {
    for (const context of row.contexts) {
      byContext.set(context, (byContext.get(context) ?? 0) + 1);
    }
  }
  console.log(
    [...byContext].map(([context, count]) => `${context} ${count}`).join(' · '),
  );
  const list = (title, picked, line) => {
    console.log(`\n## ${title} (${picked.length})`);
    for (const row of picked) console.log(`- ${row.at} ${line(row)}`);
  };
  const where = (row) =>
    `[${row.contexts.join(', ')}${row.media ? ', media' : ''}${row.primary ? ', primary' : ''}]`;
  list(
    'redundant',
    rows.filter((row) => row.redundant.length > 0),
    (row) =>
      `${where(row)} ${row.redundant.map((name) => `${name}="${row.written[name]}"`).join(' ')}`,
  );
  list(
    'differs',
    rows.filter((row) => row.differs.length > 0),
    (row) =>
      `${where(row)} ${row.differs.map((name) => `${name}="${row.written[name]}"`).join(' ')} → resolves ${row.resolved?.join(' | ')}`,
  );
  list(
    'bound',
    rows.filter((row) => row.bound.length > 0),
    (row) => `${where(row)} ${row.bound.join(', ')}`,
  );
  if (args.has('--before')) {
    list(
      'changed by the flip',
      rows.filter(
        (row) =>
          row.before !== null &&
          row.resolved !== null &&
          (row.resolved.length !== row.before.length ||
            row.resolved.some((look) => !row.before.includes(look))),
      ),
      (row) =>
        `${where(row)} ${JSON.stringify(row.written)} was ${row.before.join(' | ')} → ${row.resolved.join(' | ')}`,
    );
  }

  const shows = new Map();
  for (const row of labels) {
    for (const style of row.resolved ?? ['(unknown)']) {
      shows.set(style, (shows.get(style) ?? 0) + 1);
    }
  }
  console.log(
    `\n${labels.length} ui-label uses: ${[...shows].map(([style, count]) => `${style} ${count}`).join(' · ')}`,
  );
  list(
    'labels: redundant',
    labels.filter((row) => row.redundant),
    (row) => `[${row.contexts.join(', ')}] uiLabelStyle="${row.written}"`,
  );
  list(
    'labels: written',
    labels.filter((row) => row.written !== null && !row.redundant),
    (row) =>
      `[${row.contexts.join(', ')}] uiLabelStyle="${row.written}" → shows ${row.resolved?.join(' | ') ?? '(unknown)'}`,
  );
  const changed = (row) =>
    row.before !== null &&
    row.resolved !== null &&
    (row.resolved.length !== row.before.length ||
      row.resolved.some((look) => !row.before.includes(look)));
  for (const name of Object.keys(ELEMENT_CONTEXTS)) {
    const picked = elements.filter((row) => row.element === name);
    const uses = new Map();
    for (const row of picked) {
      for (const context of row.contexts) {
        uses.set(context, (uses.get(context) ?? 0) + 1);
      }
    }
    console.log(
      `\n# ${name}: ${picked.length} uses (${[...uses].map(([context, count]) => `${context} ${count}`).join(' · ')})`,
    );
    const inputsText = (row, names) =>
      names.map((input) => `${input}="${row.written[input]}"`).join(' ');
    list(
      `${name} · redundant`,
      picked.filter((row) => row.redundant.length > 0),
      (row) => `${where(row)} ${inputsText(row, row.redundant)}`,
    );
    list(
      `${name} · differs`,
      picked.filter((row) => row.differs.length > 0),
      (row) =>
        `${where(row)} ${inputsText(row, row.differs)} → resolves ${row.resolved?.join(' | ')}`,
    );
    list(
      `${name} · bound`,
      picked.filter((row) => row.bound.length > 0),
      (row) => `${where(row)} ${row.bound.join(', ')}`,
    );
    if (ELEMENT_CONTEXTS[name].instead !== undefined) {
      list(
        `${name} · not drawn there`,
        picked.filter((row) => row.misplaced.length > 0),
        (row) =>
          `${where(row)} ${row.misplaced.map((m) => `${m.context}: ${m.instead}`).join('; ')}`,
      );
    }
    if (args.has('--before')) {
      list(
        `${name} · changed by its table`,
        picked.filter(changed),
        (row) =>
          `${where(row)} ${JSON.stringify(row.written)} was ${row.before.join(' | ')} → ${row.resolved.join(' | ')}`,
      );
    }
  }
}
