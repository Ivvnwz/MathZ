import { useCallback, useEffect, useRef, useState } from 'react';
import { requestSpeech } from '../ai/client';

const MAX_CHARS = 2400;

export function splitIntoSpeechChunks(text: string, maxChars = MAX_CHARS): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const chunks: string[] = [];
  let rest = normalized;

  while (rest.length > maxChars) {
    const window = rest.slice(0, maxChars);
    const boundaries = ['. ', '! ', '? ', '; ', ', ', ' '].map((separator) => window.lastIndexOf(separator));
    const boundary = boundaries.find((index) => index > maxChars * 0.5) ?? window.lastIndexOf(' ');
    const splitAt = boundary > 0 ? boundary + 1 : maxChars;
    chunks.push(rest.slice(0, splitAt).trim());
    rest = rest.slice(splitAt).trim();
  }

  if (rest) chunks.push(rest);
  return chunks;
}

export function useSpeechPlayer() {
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const releaseAudioRef = useRef<(() => void) | null>(null);
  const urlsRef = useRef(new Set<string>());

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    releaseAudioRef.current?.();
    audioRef.current?.pause();
    audioRef.current = null;
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    urlsRef.current.clear();
    setSpeaking(false);
  }, []);

  const playAudio = useCallback((blob: Blob, signal: AbortSignal) => new Promise<void>((resolve) => {
    const url = URL.createObjectURL(blob);
    urlsRef.current.add(url);
    const audio = new Audio(url);
    audioRef.current = audio;

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      if (urlsRef.current.delete(url)) URL.revokeObjectURL(url);
      if (audioRef.current === audio) audioRef.current = null;
      if (releaseAudioRef.current === finish) releaseAudioRef.current = null;
      resolve();
    };

    audio.onended = finish;
    audio.onerror = finish;
    releaseAudioRef.current = finish;

    if (signal.aborted) finish();
    else void audio.play().catch(finish);
  }), []);

  const play = useCallback(async (text: string, lang: string) => {
    stop();

    const chunks = splitIntoSpeechChunks(text);
    if (!chunks.length) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setError(false);
    setSpeaking(true);

    try {
      for (const chunk of chunks) {
        if (controller.signal.aborted) return;
        const blob = await requestSpeech(chunk, lang, controller.signal);
        if (controller.signal.aborted) return;
        await playAudio(blob, controller.signal);
      }
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setSpeaking(false);
    }
  }, [playAudio, stop]);

  useEffect(() => () => {
    abortRef.current?.abort();
    releaseAudioRef.current?.();
    audioRef.current?.pause();
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    urlsRef.current.clear();
  }, []);

  return { speaking, error, play, stop, clearError: () => setError(false) };
}
