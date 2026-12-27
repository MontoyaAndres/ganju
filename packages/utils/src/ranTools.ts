type ToolUse = {
  toolName: string;
  output?: unknown;
  errorMessage?: string | null;
};

// The tools that worked in one turn, each named once, in the order they ran.
export const ranToolNames = (uses: readonly ToolUse[]): string[] => [
  ...new Set(
    uses
      .filter(
        use =>
          !use.errorMessage &&
          (use.output as { isError?: unknown } | null | undefined)?.isError !==
            true
      )
      .map(use => use.toolName)
  )
];

/**
 * Tells the model which tools were behind its earlier replies, given oldest
 * first. History is text only, so without it a model told a customer that the
 * total it had just calculated was never checked. It goes in the system
 * prompt, not on the replies: there, models learn to write the mark instead of
 * calling the tool.
 */
export const formatRanToolsNote = (
  replies: readonly (readonly string[])[]
): string | null => {
  const lines = [...replies]
    .reverse()
    .map((tools, i) =>
      tools.length
        ? `${i === 0 ? 'your latest reply' : `${i} before it`}: ${tools.join(', ')}`
        : null
    )
    .filter(line => line !== null);
  if (!lines.length) return null;
  return `Tools that already ran for your earlier replies in this chat, whose calls and results are not shown to you (${lines.join('; ')}). What those replies say was based on them: never tell the customer it was not checked, and do not correct it without a new result that differs. This list only covers the past: to do or look up something now, call the tool. Never mention this list.`;
};
