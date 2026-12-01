/** What a run of code is, as the code block inks it. */
export const CodeTone = {
  Plain: 'PLAIN',
  Tag: 'TAG',
  Name: 'NAME',
  Value: 'VALUE',
  Keyword: 'KEYWORD',
  Mark: 'MARK',
  Comment: 'COMMENT',
} as const;
export type CodeTone = (typeof CodeTone)[keyof typeof CodeTone];

export interface CodeRun {
  readonly text: string;
  readonly tone: CodeTone;
}

const TEMPLATE =
  /(<!--[\s\S]*?-->)|(<\/?)([A-Za-z][\w:-]*)|(\/?>)|(@(?:for|if|else|switch|case|default|empty|defer|placeholder|loading|let)\b)|(\{\{[\s\S]*?\}\})|("[^"]*"|'[^']*')|([{}()=;])/g;
const ATTRIBUTE = /[[(*#@]?[\w:.-]+[\])]*(?==|[\s/>])/y;
const SCRIPT =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("[^"]*"|'[^']*'|`[^`]*`)|\b(import|from|export|const|let|type|interface|readonly|return|new|as)\b|([{}()[\];,.:=<>])/g;

/**
 * Cuts code into runs by what each is, so the block can set a tag, a name
 * and a value apart. Two small grammars and no library: an Angular template
 * (tags, attributes, values, control flow, interpolation) and, for a line
 * that begins `import`, a script. It never fails: anything it does not
 * know is plain.
 */
export function highlight(code: string): readonly CodeRun[] {
  return /^\s*import\b/.test(code) ? scriptRuns(code) : templateRuns(code);
}

function scriptRuns(code: string): readonly CodeRun[] {
  const runs: CodeRun[] = [];
  let at = 0;
  for (const match of code.matchAll(SCRIPT)) {
    const [text, comment, text2, keyword] = match;
    const index = match.index ?? 0;
    if (index > at) push(runs, code.slice(at, index), CodeTone.Plain);
    push(
      runs,
      text,
      comment !== undefined
        ? CodeTone.Comment
        : text2 !== undefined
          ? CodeTone.Value
          : keyword !== undefined
            ? CodeTone.Keyword
            : CodeTone.Mark,
    );
    at = index + text.length;
  }
  if (at < code.length) push(runs, code.slice(at), CodeTone.Plain);
  return runs;
}

function templateRuns(code: string): readonly CodeRun[] {
  const runs: CodeRun[] = [];
  let at = 0;
  let inTag = false;
  const plain = (until: number): void => {
    if (until <= at) return;
    const text = code.slice(at, until);
    if (inTag) attributeRuns(runs, text);
    else push(runs, text, CodeTone.Plain);
  };
  for (const match of code.matchAll(TEMPLATE)) {
    const [text, comment, open, tag, close, flow, binding, value, mark] = match;
    const index = match.index ?? 0;
    plain(index);
    if (comment !== undefined) push(runs, text, CodeTone.Comment);
    else if (open !== undefined && tag !== undefined) {
      push(runs, open, CodeTone.Mark);
      push(runs, tag, CodeTone.Tag);
      inTag = true;
    } else if (close !== undefined) {
      push(runs, text, CodeTone.Mark);
      inTag = false;
    } else if (flow !== undefined && !inTag) push(runs, text, CodeTone.Keyword);
    else if (binding !== undefined) push(runs, text, CodeTone.Value);
    else if (value !== undefined) {
      push(runs, text, inTag ? CodeTone.Value : CodeTone.Plain);
    } else if (mark !== undefined) push(runs, text, CodeTone.Mark);
    else push(runs, text, CodeTone.Plain);
    at = index + text.length;
  }
  plain(code.length);
  return runs;
}

/** The inside of a tag between its values: names apart from the space. */
function attributeRuns(runs: CodeRun[], text: string): void {
  let at = 0;
  while (at < text.length) {
    ATTRIBUTE.lastIndex = at;
    const name = ATTRIBUTE.exec(`${text} `);
    if (name !== null && name[0].length > 0 && name.index === at) {
      push(runs, name[0], CodeTone.Name);
      at += name[0].length;
    } else {
      push(runs, text.charAt(at), CodeTone.Plain);
      at += 1;
    }
  }
}

/** Adds a run, joining it to the last when both are the same tone. */
function push(runs: CodeRun[], text: string, tone: CodeTone): void {
  if (text === '') return;
  const last = runs.at(-1);
  if (last !== undefined && last.tone === tone) {
    runs[runs.length - 1] = { text: last.text + text, tone };
  } else {
    runs.push({ text, tone });
  }
}
