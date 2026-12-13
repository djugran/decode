# Decode

**Python error messages explained in plain language, in your language. As you get better, Decode shows you more of the real error, so you learn to read it yourself.**

Built for BUILD 4 ALL (CS4ALL), December 2026.

## The problem

To a beginner, a Python traceback looks like a wall of jargon:

```
Traceback (most recent call last):
  File "grade_calculator.py", line 27, in <module>
    print(name + " has an average of " + avg + " (" + letter(avg) + ")")
TypeError: can only concatenate str (not "float") to str
```

Many students give up here, or paste it into a chatbot that just hands them fixed code. That's even harder when English isn't their first language.

## What Decode does

- **Explains errors as you type.** Every red squiggle gets a short plain-language note at the end of the line, and a full explanation when you hover.
- **Run with Explain (▶ or Ctrl+Alt+R).** Runs your file. If it crashes, Decode highlights the line, and explains the error in the Decode sidebar, or in a hover if you've turned the sidebar off.
- **Hints first.** Decode tells you what went wrong and where to look, then asks a guiding question. It doesn't show the corrected code unless you ask.
- **Fix it, one error at a time.** If you're stuck, **Fix it** shows your line in red with the fix in green right under it. Press **Enter** to accept and Decode jumps straight to the next error (or re-runs the file to find the next crash). Press **Esc** to stop. Simple fixes (missing colons, typos in names, `=` vs `==`, unclosed brackets and quotes, wrong-capital dictionary keys) work offline. Everything else uses Groq. Fixes don't count toward levelling up, and the button can be turned off with `decode.allowFixes` (for example, by a teacher).
- **Your language.** Explanations in English, Spanish, Hindi, Chinese, Vietnamese, Korean, Arabic, Portuguese, French or Gujarati.
- **Three help levels:**
  - **Level 1, Full explanation:** a plain-language explanation. The original error stays hidden unless you open it.
  - **Level 2, Explanation + real error:** the explanation and the original error, with the parts worth reading highlighted.
  - **Level 3, Real error only:** the original error. Decode only explains it if you ask for a hint.

  In **Auto** mode, fixing 5 errors without clicking "Still confused" moves you up a level.
- **Works offline.** Built-in explanations cover the 20+ most common beginner errors in English and Spanish, with no internet or API key. A free Groq API key adds AI explanations for any error, in any of the supported languages.
- **Your preferences:**
  - Language and help level.
  - **Short** (one sentence and a hint) or **Detailed** (a fuller explanation, an everyday comparison, and an example of the same mistake).
  - Friendly or direct tone.
  - When the sidebar shows up: only when you need it, always, or never (hovers only).

  Change them from the sidebar, **Decode: Choose My Preferences**, or VS Code Settings.

## Try it

1. Install **Node.js** and **Python**. The **Python extension** for VS Code is recommended, since it finds errors as you type.
2. Open this folder in VS Code and run `npm install` in the terminal.
3. Press **F5**. A second VS Code window opens with Decode running and the `samples` folder open.
4. Open `samples/grade_calculator.py` and press ▶ **Run with Explain**. Fix the error and run again.
5. Optional: run **Decode: Set Groq API Key** from the Command Palette (Ctrl+Shift+P) and paste a free key from [console.groq.com/keys](https://console.groq.com/keys).

Or install the packaged extension: in VS Code, go to **Extensions → ⋯ → Install from VSIX…** and pick `decode-0.4.4.vsix`.

## How it works

- **Editor errors:** Decode listens to VS Code's diagnostics (`onDidChangeDiagnostics`). It waits until you stop typing, then explains up to 3 errors per file.
- **Crashes:** Run with Explain runs Python in the background, captures the error output, and parses the traceback to find the error type, message and the frame in *your* file (`src/traceback.ts`).
- **Explanations** come from, in order: a cache → Groq AI (with a strict prompt: plain language, chosen language and tone, hints only, never corrected code, JSON output) → built-in pattern-matched explanations (`src/rules.ts`) → a generic fallback. If Groq is rate-limited or unreachable, Decode switches to built-in explanations automatically.
- **Highlights:** the AI (or the rule) picks the substrings of the real error that matter most. Decode only keeps ones that really appear in the error, and highlights them at Level 2.
- **Privacy:** only the error and about 10 lines of code around it are sent to Groq, and only when a key is set. The key is stored in VS Code's encrypted secret storage, never in settings or code.

## Built with

TypeScript, the VS Code Extension API, the Groq API (default model `openai/gpt-oss-20b`), and Node's `child_process`. No runtime dependencies. Built with help from Claude (Anthropic) as a coding assistant.

## Limitations and what's next

- Run with Explain can't answer `input()` prompts yet. Decode tells you to use the normal Run button for those.
- VS Code doesn't let one extension remove another extension's error text, so Pylance's original message (and Copilot's "Fix" button, if Copilot is installed) still appears in the hover for errors found while typing. Decode doesn't add crashes to the Problems panel by default for the same reason. You can turn that on with `decode.showInProblemsPanel`.
- Next: more offline languages, JavaScript and Java support, and a teacher view that shows which errors a class struggles with most.
