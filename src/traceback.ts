// Parses Python tracebacks into the parts Decode needs: error type, message, and the line in the student's file.

export interface ParsedTraceback {
  errorType: string;
  message: string;
  file?: string;
  line?: number;
  codeLine?: string;
  raw: string;
}

const FRAME = /^\s*File "(.+?)", line (\d+)/;
const FINAL = /^([A-Za-z_][\w.]*)(?::\s?(.*))?$/;

export function samePath(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+/g, '/').toLowerCase();
  return norm(a) === norm(b);
}

export function parseTraceback(stderr: string, targetFile?: string): ParsedTraceback | null {
  const lines = stderr.replace(/\r\n/g, '\n').split('\n');

  // The error itself is the last non-empty line that starts at column 0 and looks like "Type: message".
  let errorType = '';
  let message = '';
  let finalIdx = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (/^\s/.test(l)) continue;
    const m = l.match(FINAL);
    if (m && (/(Error|Exception|Interrupt|Exit|Warning|Iteration)$/.test(m[1]) || m[2] !== undefined)) {
      errorType = m[1];
      message = (m[2] ?? '').trim();
      finalIdx = i;
      break;
    }
  }
  if (finalIdx === -1) return null;

  // Collect frames. Prefer the last frame inside the student's own file.
  type Frame = { file: string; line: number; code?: string };
  const frames: Frame[] = [];
  for (let i = 0; i < finalIdx; i++) {
    const m = lines[i].match(FRAME);
    if (!m) continue;
    const next = lines[i + 1];
    const code = next !== undefined && /^\s{2,}\S/.test(next) && !FRAME.test(next) && !/^\s*[\^~]+\s*$/.test(next)
      ? next.trim()
      : undefined;
    frames.push({ file: m[1], line: parseInt(m[2], 10), code });
  }

  let chosen: Frame | undefined;
  if (targetFile) {
    for (let i = frames.length - 1; i >= 0; i--) {
      if (samePath(frames[i].file, targetFile)) { chosen = frames[i]; break; }
    }
  }
  chosen = chosen ?? frames[frames.length - 1];

  // Start the raw text at "Traceback" (or the first frame) so program output isn't included.
  let start = lines.findIndex(l => l.startsWith('Traceback (most recent call last)'));
  if (start === -1) start = lines.findIndex(l => FRAME.test(l));
  if (start === -1 || start > finalIdx) start = finalIdx;
  const raw = lines.slice(start, finalIdx + 1).join('\n');

  return {
    errorType,
    message,
    file: chosen?.file,
    line: chosen?.line,
    codeLine: chosen?.code,
    raw,
  };
}
