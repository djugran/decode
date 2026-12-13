// Runs a Python file in the background and captures what it prints, so crashes can be explained.

import { spawn } from 'child_process';
import * as path from 'path';

export interface RunResult {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  python: string;
}

export class PythonNotFoundError extends Error {}

function runOnce(cmd: string, args: string[], file: string, timeoutMs: number): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(cmd, [...args, '-X', 'utf8', file], {
        cwd: path.dirname(file),
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
        windowsHide: true,
      });
    } catch (e) {
      reject(e);
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);
    child.stdout.on('data', d => (stdout += d.toString()));
    child.stderr.on('data', d => (stderr += d.toString()));
    child.on('error', err => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', code => {
      clearTimeout(timer);
      resolve({ ok: code === 0 && !timedOut, exitCode: code, stdout, stderr, timedOut, python: [cmd, ...args].join(' ') });
    });
    // No one can type into this run, so close input right away. input() will raise EOFError, which Decode explains.
    child.stdin.end();
  });
}

/** Tries each candidate interpreter until one starts. */
export async function runPython(file: string, candidates: string[], timeoutMs = 20000): Promise<RunResult> {
  let lastErr: unknown;
  for (const cand of candidates) {
    if (!cand) continue;
    const [cmd, ...args] = cand.match(/"[^"]+"|\S+/g)!.map(s => s.replace(/^"|"$/g, ''));
    // A path containing spaces should be passed whole.
    const exe = /[\\/]/.test(cand) && !cand.startsWith('"') ? cand : cmd;
    const exeArgs = exe === cand ? [] : args;
    try {
      const r = await runOnce(exe, exeArgs, file, timeoutMs);
      // The Windows Store "python" stub prints a message and exits 9009 without running anything.
      if (r.exitCode === 9009 && !r.stdout && /Microsoft Store|was not found/i.test(r.stderr)) {
        lastErr = new Error(r.stderr);
        continue;
      }
      return r;
    } catch (e: any) {
      lastErr = e;
      if (e?.code === 'ENOENT' || e?.code === 'EACCES') continue;
      throw e;
    }
  }
  throw new PythonNotFoundError(`Couldn't start Python. ${lastErr instanceof Error ? lastErr.message : ''}`);
}
