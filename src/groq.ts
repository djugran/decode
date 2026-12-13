// Minimal Groq client. Groq uses the OpenAI-compatible chat completions format.

export class GroqError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

const URL = 'https://api.groq.com/openai/v1/chat/completions';

export async function groqChat(
  apiKey: string,
  model: string,
  messages: { role: string; content: string }[],
  timeoutMs = 15000,
): Promise<string> {
  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.3,
    max_completion_tokens: 900,
    response_format: { type: 'json_object' },
  };
  // GPT-OSS models "think" before answering. Keep that short so explanations feel instant.
  if (model.startsWith('openai/gpt-oss')) body.reasoning_effort = 'low';

  const send = async (b: Record<string, unknown>) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(b),
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await send(body);

  // Some models don't support JSON mode or reasoning_effort. Retry once without them.
  if (res.status === 400) {
    const text = await res.text();
    if (/response_format|json|reasoning_effort/i.test(text) && !/model_not_found|does not exist/i.test(text)) {
      delete body.response_format;
      delete body.reasoning_effort;
      res = await send(body);
    } else {
      throw new GroqError(extractMessage(text), 400, extractCode(text));
    }
  }

  if (!res.ok) {
    const text = await res.text();
    throw new GroqError(extractMessage(text), res.status, extractCode(text));
  }

  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new GroqError('Groq returned an empty answer', 502);
  return content;
}

function extractMessage(text: string): string {
  try {
    return JSON.parse(text)?.error?.message ?? text.slice(0, 300);
  } catch {
    return text.slice(0, 300);
  }
}

function extractCode(text: string): string | undefined {
  try {
    return JSON.parse(text)?.error?.code;
  } catch {
    return undefined;
  }
}
