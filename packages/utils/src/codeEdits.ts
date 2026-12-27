export interface CodeEdit {
  file: string;
  old_text: string;
  new_text: string;
}

/**
 * Replaces exact pieces of a project's files, in order, so a small change
 * doesn't mean writing every file again. Each piece must be in its file once:
 * otherwise the change could land in the wrong place.
 */
export const applyCodeEdits = (
  files: Record<string, string>,
  edits: readonly CodeEdit[]
): Record<string, string> => {
  const next = { ...files };
  edits.forEach(({ file, old_text: before, new_text: after }, i) => {
    const which = `Edit ${i + 1} (${file})`;
    if (!Object.hasOwn(next, file)) {
      throw new Error(
        `${which}: no such file. The files are: ${Object.keys(next).join(', ')}`
      );
    }
    if (typeof before !== 'string' || !before || typeof after !== 'string') {
      throw new Error(`${which} needs old_text and new_text`);
    }
    const text = next[file]!;
    const at = text.indexOf(before);
    if (at === -1) {
      throw new Error(
        `${which}: old_text is not in the file. Copy it exactly as read, with its spaces and line breaks.`
      );
    }
    if (text.indexOf(before, at + 1) !== -1) {
      throw new Error(
        `${which}: old_text is in the file more than once. Include more of the lines around it.`
      );
    }
    next[file] = text.slice(0, at) + after + text.slice(at + before.length);
  });
  return next;
};

export interface CodePart {
  fromLine: number;
  toLine: number;
  totalLines: number;
  text: string;
  // Set when the line is longer than the limit: where its next piece starts.
  nextColumn: number | null;
}

/**
 * The whole lines of a file that fit in `maxChars`, starting at `fromLine`. A
 * line longer than that comes alone, in pieces, by `fromColumn`.
 */
export const readCodePart = (
  text: string,
  fromLine: number,
  maxChars: number,
  fromColumn = 1
): CodePart => {
  const lines = text.split('\n');
  if (fromLine < 1 || fromLine > lines.length) {
    throw new Error(`fromLine must be between 1 and ${lines.length}`);
  }
  const first = lines[fromLine - 1]!;
  if (fromColumn > 1 || first.length + 1 > maxChars) {
    if (fromColumn < 1 || fromColumn > Math.max(first.length, 1)) {
      throw new Error(
        `fromColumn must be between 1 and ${Math.max(first.length, 1)}`
      );
    }
    const end = fromColumn - 1 + maxChars;
    return {
      fromLine,
      toLine: fromLine,
      totalLines: lines.length,
      text: first.slice(fromColumn - 1, end),
      nextColumn: end < first.length ? end + 1 : null
    };
  }
  let end = fromLine - 1;
  let size = 0;
  while (end < lines.length && size + lines[end]!.length + 1 <= maxChars) {
    size += lines[end]!.length + 1;
    end++;
  }
  return {
    fromLine,
    toLine: end,
    totalLines: lines.length,
    text: lines.slice(fromLine - 1, end).join('\n'),
    nextColumn: null
  };
};
