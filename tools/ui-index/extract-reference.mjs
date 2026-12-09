/**
 * What an element's reference says beyond its signal API, read out of the
 * element's own source so nobody writes it by hand:
 *
 *   slots              what can be projected into it     (its template)
 *   custom properties  the styling hooks it offers       (its stylesheet)
 *   state attributes   the `data-*` it stamps on itself  (its `host`)
 *
 * Every function here is pure: text and syntax nodes in, plain records
 * out. `build-ui-index.mjs` reads the files and calls them.
 */
import ts from 'typescript';

/** How a custom property reaches a consumer. */
export const CssVarAccess = {
  /** The consumer sets it; the element reads it with a fallback. */
  Set: 'SET',
  /** The element publishes it on `:root`; the consumer reads it. */
  Read: 'READ',
};

const CUSTOM_PROPERTY = /--ui-[a-z0-9-]*[a-z0-9]/g;

function oneLine(text) {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The slots of one template, in source order: the `select` of every
 * `<ng-content>`, an empty string for the default slot. A slot written
 * twice (once per branch of an `@if`) is one slot.
 */
export function slotsOf(template) {
  const slots = [];
  const markup = template.replace(/<!--[\s\S]*?-->/g, '');
  for (const [, attributes] of markup.matchAll(/<ng-content\b([^>]*)>/g)) {
    const select = attributes.match(/\bselect\s*=\s*(["'])([\s\S]*?)\1/);
    const slot = oneLine(select?.[2] ?? '');
    if (!slots.includes(slot)) slots.push(slot);
  }
  return slots;
}

function withoutCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** The text of a `var()` fallback: from after the comma to the closing paren. */
function fallbackAt(text, start) {
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (char === '(') depth += 1;
    else if (char === ')') {
      if (depth === 0) return oneLine(text.slice(start, index));
      depth -= 1;
    }
  }
  return oneLine(text.slice(start));
}

/**
 * Every `--ui-*` declaration of one stylesheet, with whether it sits in a
 * plain `:root` rule and the value it is given.
 */
export function cssDeclarations(css) {
  const text = withoutCssComments(css);
  const declarations = [];
  /** The prelude of each open block, innermost last. */
  const open = [];
  let chunk = '';
  const declare = () => {
    const match = chunk.match(/^\s*(--ui-[a-z0-9-]*[a-z0-9])\s*:([\s\S]*)$/);
    if (match) {
      const rule = [...open].reverse().find((prelude) => !/^@/.test(prelude));
      declarations.push({
        name: match[1],
        value: oneLine(match[2]),
        onRoot: rule !== undefined && /^:root$/.test(rule),
      });
    }
    chunk = '';
  };
  for (const char of text) {
    if (char === '{') {
      open.push(oneLine(chunk));
      chunk = '';
    } else if (char === '}') {
      declare();
      open.pop();
    } else if (char === ';') {
      declare();
    } else {
      chunk += char;
    }
  }
  return declarations;
}

/** Every `var(--ui-*)` of one stylesheet, with its fallback (null for none). */
export function cssReads(css) {
  const text = withoutCssComments(css);
  const reads = [];
  const pattern = /var\(\s*(--ui-[a-z0-9-]*[a-z0-9])\s*(,|\))/g;
  for (const match of text.matchAll(pattern)) {
    reads.push({
      name: match[1],
      fallback:
        match[2] === ','
          ? fallbackAt(text, match.index + match[0].length)
          : null,
    });
  }
  return reads;
}

/**
 * The custom properties one element offers, from its own stylesheet.
 *
 * A stylesheet is full of `--ui-*` names that are plumbing: a value the
 * element sets for its own rules, or one its class writes from TypeScript.
 * Two shapes are a contract with whoever uses the element:
 *
 *   SET   the sheet reads the name with a fallback and never assigns it,
 *         and no code of `libs/ui` names it: only a consumer can set it.
 *   READ  the sheet assigns the name on `:root`: it is published for
 *         everything else to read.
 *
 * `namedInCode` is every `--ui-*` name the library's TypeScript and
 * templates mention (a host style binding, a `setProperty`). `value` is
 * what holds when the consumer does nothing: the fallback a SET property
 * is read with (each one, where the sheet reads it with several), or the
 * value a READ property is published with.
 */
export function cssVarsOf(css, namedInCode = new Set()) {
  const declarations = cssDeclarations(css);
  const assigned = new Set(declarations.map((entry) => entry.name));
  const vars = [];
  const seen = new Set();

  for (const declaration of declarations) {
    if (!declaration.onRoot || seen.has(declaration.name)) continue;
    seen.add(declaration.name);
    vars.push({
      name: declaration.name,
      cssVarAccess: CssVarAccess.Read,
      value: declaration.value,
    });
  }

  const fallbacks = new Map();
  for (const read of cssReads(css)) {
    if (read.fallback === null) continue;
    if (assigned.has(read.name) || namedInCode.has(read.name)) continue;
    const known = fallbacks.get(read.name) ?? [];
    if (!known.includes(read.fallback)) known.push(read.fallback);
    fallbacks.set(read.name, known);
  }
  for (const [name, values] of fallbacks) {
    vars.push({
      name,
      cssVarAccess: CssVarAccess.Set,
      value: values.join(' / '),
    });
  }
  return vars;
}

/** Every `--ui-*` name a template mentions, comments left out. */
export function customPropertiesInMarkup(markup) {
  return new Set(
    markup.replace(/<!--[\s\S]*?-->/g, '').match(CUSTOM_PROPERTY) ?? [],
  );
}

/**
 * Every `--ui-*` name a TypeScript file mentions in a string or a template
 * literal: a host binding, a `setProperty` call, an inline template. A name
 * in a comment (the element's own `@uiCssVar` line) is not a use.
 */
export function customPropertiesInSource(source) {
  const names = new Set();
  const visit = (node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      for (const name of node.text.match(CUSTOM_PROPERTY) ?? []) {
        names.add(name);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

function propertyKey(property) {
  if (!ts.isPropertyAssignment(property)) return null;
  const { name } = property;
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) return name.text;
  return null;
}

/** The string literals an Angular expression holds, empty ones left out. */
function literalsIn(expression) {
  const values = [];
  for (const match of expression.matchAll(/'([^']*)'|"([^"]*)"/g)) {
    const value = match[1] ?? match[2];
    if (value !== '' && !values.includes(value)) values.push(value);
  }
  return values;
}

/**
 * The `data-*` attributes one element stamps on its own host, from the
 * `host` literal of its decorator, in source order.
 *
 * `members` maps a class property to its row of the signal API
 * (`uiButtonStyle` → `{ name, values, valueType }`); it is how a binding
 * names the public inputs it follows and, for a binding that is one bare
 * input (`'uiControlSize()'`), the values that input takes. A binding that
 * calls none of them carries the element's own state.
 */
export function hostAttrsOf(host, members = new Map()) {
  if (!host || !ts.isObjectLiteralExpression(host)) return [];
  const attrs = [];
  for (const property of host.properties) {
    const key = propertyKey(property);
    if (key === null) continue;
    const bound = key.match(/^\[attr\.(data-[a-z0-9-]+)\]$/);
    const fixed = key.match(/^data-[a-z0-9-]+$/);
    if (!bound && !fixed) continue;
    const name = bound ? bound[1] : key;
    if (name === 'data-testid') continue;
    const { initializer } = property;
    if (!ts.isStringLiteralLike(initializer)) continue;

    if (fixed) {
      attrs.push({
        name,
        values: initializer.text === '' ? '' : `'${initializer.text}'`,
        inputs: [],
      });
      continue;
    }

    const expression = initializer.text;
    const called = [];
    for (const [, member] of expression.matchAll(/\b([A-Za-z_]\w*)\(\)/g)) {
      const row = members.get(member);
      if (row !== undefined && !called.includes(row)) called.push(row);
    }
    const literals = literalsIn(expression);
    const [only] = called;
    const bare =
      called.length === 1 &&
      /^\s*[A-Za-z_]\w*\(\)\s*(\?\?\s*null\s*)?$/.test(expression);
    attrs.push({
      name,
      values:
        literals.length > 0
          ? literals.map((value) => `'${value}'`).join(' | ')
          : bare
            ? only.values || only.valueType
            : '',
      inputs: called.map((row) => row.name),
    });
  }
  return attrs;
}

/**
 * One `@uiSlot` line as the slot it names and its sentence. The slot is
 * written as its `select` (`[sheet-title]`, in backticks when it holds a
 * space) or the word `default`; `known` is the element's real slots, so a
 * select with a comma in it is still matched whole.
 */
export function slotTag(text, known = []) {
  const line = oneLine(text);
  const ticked = line.match(/^`([^`]+)`\s*(.*)$/);
  if (ticked) return { select: ticked[1], doc: ticked[2] };
  const selects = known
    .filter((select) => select !== '')
    .sort((a, b) => b.length - a.length);
  for (const select of selects) {
    if (line === select) return { select, doc: '' };
    if (line.startsWith(`${select} `)) {
      return { select, doc: line.slice(select.length + 1) };
    }
  }
  const [first = '', ...rest] = line.split(' ');
  return {
    select: first === 'default' ? '' : first,
    doc: rest.join(' '),
  };
}

/** One `@uiCssVar` or `@uiState` line as the name it starts with and its sentence. */
export function namedTag(text) {
  const [first = '', ...rest] = oneLine(text).split(' ');
  return { name: first.replace(/`/g, ''), doc: rest.join(' ') };
}
