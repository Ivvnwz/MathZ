import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, '..');
const distDir = path.join(rootDir, 'dist');

const PORT = Number(process.env.PORT ?? 8787);
const GROQ_API_KEY = process.env.GROQ_API_KEY?.trim() ?? '';
const GROQ_MODEL = process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY?.trim() ?? '';
const DEFAULT_VOICE = process.env.ELEVENLABS_VOICE_ID?.trim() || '21m00Tcm4TlvDq8ikWAM';

const VOICE_BY_LANG = {
  es: process.env.ELEVENLABS_VOICE_ID_ES?.trim() || DEFAULT_VOICE,
  en: process.env.ELEVENLABS_VOICE_ID_EN?.trim() || DEFAULT_VOICE,
  ja: process.env.ELEVENLABS_VOICE_ID_JA?.trim() || DEFAULT_VOICE,
  fr: process.env.ELEVENLABS_VOICE_ID_FR?.trim() || DEFAULT_VOICE,
  de: process.env.ELEVENLABS_VOICE_ID_DE?.trim() || DEFAULT_VOICE,
  pt: process.env.ELEVENLABS_VOICE_ID_PT?.trim() || DEFAULT_VOICE,
};

const app = express();
app.use(express.json({ limit: '1mb' }));

const hits = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip ?? 'unknown';
  let entry = hits.get(key);
  if (!entry || now > entry.reset) {
    entry = { count: 0, reset: now + 60_000 };
  }
  entry.count += 1;
  hits.set(key, entry);
  if (entry.count > 60) {
    res.status(429).json({ error: 'rate_limit' });
    return;
  }
  next();
}

app.get('/api/health', (_req, res) => {
  res.json({ chat: Boolean(GROQ_API_KEY), tts: Boolean(ELEVENLABS_API_KEY) });
});

app.post('/api/chat', rateLimit, async (req, res) => {
  if (!GROQ_API_KEY) {
    res.status(503).json({ error: 'no_api_key' });
    return;
  }

  const body = req.body ?? {};
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    res.status(400).json({ error: 'invalid_messages' });
    return;
  }

  const messages = body.messages
    .slice(-20)
    .filter((message) => message
      && (message.role === 'user' || message.role === 'assistant')
      && typeof message.content === 'string')
    .map((message) => ({ role: message.role, content: message.content.slice(0, 6000) }));

  if (messages.length === 0) {
    res.status(400).json({ error: 'invalid_messages' });
    return;
  }

  const system = typeof body.system === 'string' ? body.system.slice(0, 12_000) : 'You are a helpful assistant.';

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (payload) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        stream: true,
        temperature: 0.4,
        max_tokens: 1024,
        messages: [{ role: 'system', content: system }, ...messages],
      }),
      signal: AbortSignal.timeout(60_000),
    });

    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => '');
      throw new Error(`groq_${upstream.status}: ${detail.slice(0, 200)}`);
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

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

        try {
          const parsed = JSON.parse(raw);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta) sendEvent({ delta });
        } catch {
          /* Ignore malformed keep-alive chunks. */
        }
      }
    }

    sendEvent({ done: true });
  } catch (error) {
    console.error('[chat]', error instanceof Error ? error.message : error);
    sendEvent({ error: 'upstream_error' });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

app.post('/api/tts', rateLimit, async (req, res) => {
  if (!ELEVENLABS_API_KEY) {
    res.status(503).json({ error: 'no_api_key' });
    return;
  }

  const body = req.body ?? {};
  if (typeof body.text !== 'string' || !body.text.trim()) {
    res.status(400).json({ error: 'invalid_text' });
    return;
  }

  const lang = String(body.lang ?? 'es').toLowerCase().split('-')[0];
  const voiceId = VOICE_BY_LANG[lang] ?? DEFAULT_VOICE;

  try {
    const upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: 'POST',
      headers: {
        'xi-api-key': ELEVENLABS_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: body.text.slice(0, 3000),
        model_id: 'eleven_multilingual_v2',
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '');
      console.error('[tts]', upstream.status, detail.slice(0, 200));
      res.status(502).json({ error: 'tts_upstream' });
      return;
    }

    const audio = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(audio);
  } catch (error) {
    console.error('[tts]', error instanceof Error ? error.message : error);
    res.status(502).json({ error: 'tts_error' });
  }
});

app.use(express.static(distDir));

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.sendFile(path.join(distDir, 'index.html'), (error) => {
    if (error) res.status(404).send('Run `npm run build` before starting the server.');
  });
});

app.listen(PORT, () => {
  console.log(`MathZ server ready on http://localhost:${PORT}`);
  console.log(`Groq chat: ${GROQ_API_KEY ? 'configured' : 'missing'} | ElevenLabs voice: ${ELEVENLABS_API_KEY ? 'configured' : 'missing'}`);
});
