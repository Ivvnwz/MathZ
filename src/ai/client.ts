export type ChatTurn = {
  role: 'user' | 'assistant';
  content: string;
};

export type ApiHealth = {
  chat: boolean;
  tts: boolean;
};

export async function requestHealth(): Promise<ApiHealth> {
  try {
    const response = await fetch('/api/health');
    if (!response.ok) return { chat: false, tts: false };
    return (await response.json()) as ApiHealth;
  } catch {
    return { chat: false, tts: false };
  }
}

export async function streamChat(
  payload: { messages: ChatTurn[]; system: string; lang: string },
  onDelta: (delta: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(data.error ?? 'chat_error');
  }

  if (!response.body) {
    throw new Error('chat_error');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';

    for (const event of events) {
      const dataLine = event.split(/\r?\n/).find((line) => line.startsWith('data:'));
      if (!dataLine) continue;

      const raw = dataLine.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;

      let parsed: { delta?: string; error?: string };
      try {
        parsed = JSON.parse(raw) as { delta?: string; error?: string };
      } catch {
        continue;
      }

      if (parsed.error) throw new Error(parsed.error);
      if (parsed.delta) {
        fullText += parsed.delta;
        onDelta(parsed.delta);
      }
    }
  }

  return fullText;
}

export async function requestSpeech(text: string, lang: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, lang }),
    signal,
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(data.error ?? 'tts_error');
  }

  return response.blob();
}
