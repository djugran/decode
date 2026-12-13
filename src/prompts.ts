import { ErrorInfo, Prefs } from './types';

export function buildMessages(e: ErrorInfo, p: Prefs): { role: 'system' | 'user'; content: string }[] {
  const tone = p.tone === 'friendly'
    ? 'warm and encouraging, like a patient older student. No exclamation-mark overload.'
    : 'clear and to the point. No filler, no cheerleading.';

  const system = [
    'You are Decode, a tutor inside VS Code that explains Python error messages to beginner programmers (high school level).',
    '',
    'Rules:',
    '- NEVER write the corrected code, the fixed line, or a code snippet that solves the problem. The student must make the fix themselves.',
    '- Explain what went wrong in plain words a 13-year-old understands. Define any technical word you have to use.',
    '- The hint should be a guiding question or nudge that leads the student to find the fix.',
    `- Write every field in ${p.language}. Keep Python keywords, variable names and code in their original form inside backticks.`,
    `- Tone: ${tone}`,
    '',
    'Reply with ONLY a JSON object with these keys:',
    '{',
    '  "title": "3 to 7 word label for the problem",',
    p.detail === 'detailed'
      ? '  "summary": "3-4 sentences: what Python was trying to do, what went wrong, and why Python cares",'
      : '  "summary": "ONE short sentence (under 20 words): what went wrong",',
    p.detail === 'detailed'
      ? '  "more": "1-2 sentences: an everyday comparison that makes the idea click",'
      : '  "more": "",',
    p.detail === 'detailed'
      ? '  "example": "a DIFFERENT tiny Python snippet (1-3 lines, not the student\'s code) that makes the same mistake, then a final comment line starting with # showing the error Python prints. Do NOT show a corrected version.",'
      : '  "example": "",',
    p.hintStyle === 'hintAndWhere'
      ? '  "where": "exactly where to look: the line number and the specific variable, symbol or part of the line",'
      : '  "where": "just the line number",',
    '  "hint": "one guiding question or nudge, never the answer",',
    '  "highlights": ["1 to 4 short substrings copied EXACTLY from the original error message that matter most, e.g. the variable name, the error type, the line number text"]',
    '}',
  ].join('\n');

  const user = [
    `Original error (what the student sees):`,
    '```',
    e.original,
    '```',
    `Error type: ${e.errorType || '(editor diagnostic)'}`,
    `Line: ${e.line}`,
    `Code around the error (line numbers on the left, >> marks the error line):`,
    '```python',
    e.context,
    '```',
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/** Builds numbered context lines with a marker on the error line. */
export function buildContext(lines: string[], line1: number, radius = 5): string {
  const start = Math.max(1, line1 - radius);
  const end = Math.min(lines.length, line1 + radius);
  const out: string[] = [];
  for (let n = start; n <= end; n++) {
    out.push(`${n === line1 ? '>>' : '  '} ${String(n).padStart(3)} | ${lines[n - 1] ?? ''}`);
  }
  return out.join('\n');
}
