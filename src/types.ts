// Shared types. Nothing in here depends on VS Code, so the core logic can be tested with plain Node.

export type Detail = 'short' | 'detailed';
export type Tone = 'friendly' | 'direct';
export type HintStyle = 'hintOnly' | 'hintAndWhere';

export interface Prefs {
  language: string;
  detail: Detail;
  tone: Tone;
  hintStyle: HintStyle;
}

/** One error, normalised so it looks the same whether it came from the editor or from running the file. */
export interface ErrorInfo {
  kind: 'diagnostic' | 'runtime';
  /** e.g. "NameError". For editor diagnostics this is often empty. */
  errorType: string;
  /** The message without the type prefix, e.g. "name 'totl' is not defined". */
  message: string;
  /** The full original text the student would normally see. */
  original: string;
  /** 1-based line number in the student's file. */
  line: number;
  /** The exact source line the error points at. */
  codeLine: string;
  /** A few numbered lines around the error, for the AI. */
  context: string;
}

export interface Explanation {
  title: string;
  summary: string;
  /** Detailed mode: an everyday comparison. */
  more?: string;
  /** Detailed mode: a tiny example of the same mistake (never the student's code, never the fix). */
  example?: string;
  where: string;
  hint: string;
  /** Exact substrings of the original error worth highlighting at Level 2. */
  highlights: string[];
  source: 'ai' | 'offline' | 'generic';
  /** Optional note shown in small print (for example, "shown in English while offline"). */
  note?: string;
}
