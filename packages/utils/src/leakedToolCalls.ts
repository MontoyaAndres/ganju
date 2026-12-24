export interface LeakedToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

const NAME_KEYS = ['action', 'name', 'tool', 'tool_name', 'function'];
const ARGUMENT_KEYS = ['arguments', 'args', 'input', 'parameters'];

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

// The index of the brace closing the object that opens at `start`, skipping
// braces inside strings; -1 when it never closes.
const closingBrace = (text: string, start: number): number => {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
};

const asToolCall = (
  parsed: unknown,
  toolNames: ReadonlySet<string>
): LeakedToolCall | null => {
  if (!isObject(parsed)) return null;
  const nameKey = NAME_KEYS.find(
    key => typeof parsed[key] === 'string' && toolNames.has(parsed[key])
  );
  if (!nameKey) return null;
  const argumentKey = ARGUMENT_KEYS.find(key => isObject(parsed[key]));
  const rest = Object.fromEntries(
    Object.entries(parsed).filter(([key]) => key !== nameKey)
  );
  return {
    name: parsed[nameKey] as string,
    arguments: argumentKey
      ? (parsed[argumentKey] as Record<string, unknown>)
      : rest
  };
};

/**
 * Some models write a tool call into their reply as JSON instead of making
 * it. The JSON naming one of the turn's tools is taken out of the text, so the
 * customer never sees it, and returned so the caller can still act on it.
 * Only a JSON object starting its own line counts.
 */
export const takeLeakedToolCalls = (
  text: string,
  toolNames: ReadonlySet<string>
): { text: string; calls: LeakedToolCall[] } => {
  if (!text.includes('{') || !toolNames.size) return { text, calls: [] };
  const calls: LeakedToolCall[] = [];
  let out = '';
  let index = 0;
  while (index < text.length) {
    const lineStart = index === 0 || text[index - 1] === '\n';
    const indent = lineStart ? /^[ \t]*/.exec(text.slice(index))![0] : '';
    const start = index + indent.length;
    if (lineStart && text[start] === '{') {
      const end = closingBrace(text, start);
      if (end !== -1) {
        let call: LeakedToolCall | null = null;
        try {
          call = asToolCall(JSON.parse(text.slice(start, end + 1)), toolNames);
        } catch {
          call = null;
        }
        if (call) {
          calls.push(call);
          index = end + 1;
          while (text[index] === ' ' || text[index] === '\t') index += 1;
          if (text[index] === '\n') index += 1;
          continue;
        }
      }
    }
    out += text[index];
    index += 1;
  }
  if (!calls.length) return { text, calls };
  const cleaned = out
    // A code block left empty once its call is taken out.
    .replace(/```[a-zA-Z]*\s*```/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text: cleaned, calls };
};

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Takes out the placeholders some models write where a file they sent goes
 * ("[image: menu1]"): the file arrives on its own, and the customer would
 * read the placeholder as text. Only names of files sent with the reply count.
 */
export const withoutSentFilePlaceholders = (
  text: string,
  sentNames: readonly string[]
): string => {
  const names = sentNames.filter(name => name.trim());
  if (!names.length || !text.includes('[')) return text;
  const placeholder = new RegExp(
    `\\[[^\\[\\]:\\n]{1,20}:\\s*(?:${names.map(escapeRegExp).join('|')})\\s*\\]`,
    'gi'
  );
  const cleaned = text.replace(placeholder, '');
  if (cleaned === text) return text;
  return cleaned
    .replace(/(?:<br\s*\/?>[ \t]*)+/gi, '\n')
    .replace(/^[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

const FILE_WORDS = [
  'image',
  'imagen',
  'imagem',
  'photo',
  'foto',
  'picture',
  'file',
  'archivo',
  'arquivo',
  'document',
  'documento',
  'video',
  'audio',
  'pdf',
  'attachment',
  'adjunto',
  'resource',
  'recurso',
  'uri'
];

const LINE_BREAK = '<br\\s*\\/?>';
const FILE_JSON = new RegExp(
  `(?<=^|\\n|${LINE_BREAK})[ \\t]*(\\{[^{}]*\\})[ \\t]*(?=$|\\n|${LINE_BREAK})`,
  'gi'
);
const FILE_BRACKET = new RegExp(
  `\\[(?:${FILE_WORDS.join('|')}):\\s*([^\\[\\]\\n]+?)\\s*\\]`,
  'gi'
);

// The file a JSON object stands for, when that is all it says.
const fileNamedIn = (json: string): string | null => {
  try {
    const entries = Object.entries(JSON.parse(json) as object);
    const [key, value] = entries[0] ?? [];
    return entries.length === 1 &&
      typeof value === 'string' &&
      FILE_WORDS.includes(key!.toLowerCase())
      ? value
      : null;
  } catch {
    return null;
  }
};

/**
 * Some models write the file they mean to send ('{ "image": "menu1" }' or
 * "[image: menu1]") instead of calling the tool, and the customer gets that
 * text and no file. Takes those out and returns the files they name, by uri or
 * by a title only one file has.
 */
export const takeWrittenFiles = <T extends { uri: string; title: string }>(
  text: string,
  files: readonly T[]
): { text: string; files: T[] } => {
  if (!files.length || !/[{[]/.test(text)) return { text, files: [] };
  const find = (name: string): T | undefined => {
    const wanted = name.trim();
    const byUri = files.find(file => file.uri === wanted);
    if (byUri) return byUri;
    const titled = files.filter(
      file => file.title.trim().toLowerCase() === wanted.toLowerCase()
    );
    return titled.length === 1 ? titled[0] : undefined;
  };
  const found = new Set<T>();
  const take = (match: string, name: string | null): string => {
    const file = name ? find(name) : undefined;
    if (!file) return match;
    found.add(file);
    return '';
  };
  const out = text
    .replace(FILE_JSON, (match, json: string) => take(match, fileNamedIn(json)))
    .replace(FILE_BRACKET, (match, name: string) => take(match, name));
  if (!found.size) return { text, files: [] };
  return {
    text: out
      .replace(/```[a-zA-Z]*\s*```/g, '')
      .replace(/(?:<br\s*\/?>[ \t]*)+/gi, '\n')
      .replace(/^[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    files: [...found]
  };
};
