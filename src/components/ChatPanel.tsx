import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Send, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { requestHealth, streamChat } from '../ai/client';
import type { ApiHealth, ChatTurn } from '../ai/client';
import { buildSystemPrompt } from '../ai/context';
import { addMessage, clearMessages, getMessages } from '../data/db';
import type { ChatMessageRecord, DiagramFile, Theme } from '../types';
import type { LanguageCode } from '../i18n';
import VoiceControls from './VoiceControls';

type Props = {
  open: boolean;
  onClose: () => void;
  diagramId: string;
  getSnapshot: () => DiagramFile;
  lang: LanguageCode;
  theme: Theme;
};

export default function ChatPanel({ open, onClose, diagramId, getSnapshot, lang, theme }: Props) {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<ApiHealth>({ chat: false, tts: false });
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;

    void getMessages(diagramId).then((saved) => {
      if (active) setMessages(saved);
    });
    void requestHealth().then((status) => {
      if (active) setHealth(status);
    });

    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [diagramId, open]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const sendMessage = useCallback(async (question: string) => {
    const content = question.trim();
    if (!content || loading) return;

    const userMessage: ChatMessageRecord = {
      diagramId,
      role: 'user',
      content,
      lang,
      createdAt: Date.now(),
    };
    const history: ChatTurn[] = [...messages, userMessage].map((message) => ({
      role: message.role,
      content: message.content,
    }));

    setMessages((current) => [...current, userMessage]);
    setInput('');
    setLoading(true);
    setStreaming('');
    setError(null);
    void addMessage(userMessage);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const answer = await streamChat(
        {
          messages: history,
          system: buildSystemPrompt(lang, getSnapshot()),
          lang,
        },
        (delta) => setStreaming((current) => current + delta),
        controller.signal,
      );

      if (controller.signal.aborted) return;

      const assistantMessage: ChatMessageRecord = {
        diagramId,
        role: 'assistant',
        content: answer,
        lang,
        createdAt: Date.now(),
      };
      setMessages((current) => [...current, assistantMessage]);
      void addMessage(assistantMessage);
    } catch (cause) {
      if (controller.signal.aborted) return;
      const code = cause instanceof Error ? cause.message : 'chat_error';
      setError(code === 'no_api_key' ? t('message.noApiKey') : t('message.chatError'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setStreaming('');
      }
    }
  }, [getSnapshot, lang, loading, messages, diagramId, t]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(input);
  };

  const handleClear = () => {
    abortRef.current?.abort();
    setMessages([]);
    setLoading(false);
    setStreaming('');
    void clearMessages(diagramId);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key !== 'Tab') return;
    const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), textarea, input, select, [href], [tabindex]:not([tabindex="-1"])',
    );
    if (!focusables?.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (!open) return null;

  const suggestions = ['chat.suggestion1', 'chat.suggestion2', 'chat.suggestion3'];
  const lastAnswer = [...messages].reverse().find((message) => message.role === 'assistant')?.content ?? '';

  return (
    <div className="chat-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        className={`chat-panel theme-${theme}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-title"
        ref={panelRef}
        onKeyDown={handleKeyDown}
      >
        <header className="chat-header">
          <div>
            <h2 id="chat-title">{t('chat.title')}</h2>
            <p>{t('chat.subtitle')}</p>
          </div>
          <div className="chat-header-actions">
            <VoiceControls compact text={lastAnswer} lang={lang} />
            <button type="button" className="chat-icon-button" onClick={onClose} aria-label={t('a11y.closeChat')}>
              <X size={17} />
            </button>
          </div>
        </header>

        <p className="chat-health" role="status">
          {health.chat ? t('status.apiReady') : t('status.apiMissing')}
        </p>
        <p className="sr-only" role="status">{loading ? t('status.thinking') : ''}</p>

        <div className="chat-messages">
          {messages.length === 0 && !loading && (
            <div className="chat-empty">
              <p>{t('chat.empty')}</p>
              {suggestions.map((key) => (
                <button key={key} type="button" onClick={() => void sendMessage(t(key))}>{t(key)}</button>
              ))}
            </div>
          )}

          {messages.map((message) => (
            <article key={message.id ?? `${message.createdAt}-${message.role}`} className={`chat-message ${message.role}`}>
              <strong>{t(message.role === 'user' ? 'chat.you' : 'chat.assistant')}</strong>
              <p>{message.content}</p>
            </article>
          ))}

          {loading && (
            <article className="chat-message assistant is-streaming">
              <strong>{t('chat.assistant')}</strong>
              <p>{streaming || t('status.thinking')}</p>
            </article>
          )}
        </div>

        {error && <p className="chat-error" role="alert">{error}</p>}

        <form className="chat-form" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="chat-message-input">{t('chat.placeholder')}</label>
          <textarea
            id="chat-message-input"
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={t('chat.placeholder')}
            rows={2}
          />
          <div className="chat-form-actions">
            <VoiceControls
              compact
              text={input}
              lang={lang}
              onTranscript={(transcript) => setInput((current) => `${current} ${transcript}`.trim())}
            />
            <div className="chat-form-buttons">
              <button type="button" className="chat-icon-button" onClick={handleClear} aria-label={t('action.clearChat')} title={t('action.clearChat')}>
                <Trash2 size={16} />
              </button>
              <button type="submit" className="chat-send" disabled={loading || !input.trim()} aria-label={t('a11y.send')}>
                <Send size={16} />
                <span>{t('action.send')}</span>
              </button>
            </div>
          </div>
        </form>

        <p className="chat-disclaimer">{t('chat.disclaimer')}</p>
      </section>
    </div>
  );
}
