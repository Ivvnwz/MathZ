import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Square, Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { requestSpeech } from '../ai/client';

type RecognitionEventLike = {
  results: { length: number; [index: number]: { 0: { transcript: string } } };
};

type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type RecognitionConstructor = new () => RecognitionLike;

function getRecognitionConstructor(): RecognitionConstructor | null {
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

type Props = {
  text: string;
  lang: string;
  onTranscript?: (transcript: string) => void;
  compact?: boolean;
};

export default function VoiceControls({ text, lang, onTranscript, compact = false }: Props) {
  const { t } = useTranslation();
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<'tts' | 'stt' | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const stopReading = useCallback(() => {
    abortRef.current?.abort();
    audioRef.current?.pause();
    audioRef.current = null;
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setSpeaking(false);
  }, []);

  const toggleReading = useCallback(async () => {
    if (speaking) {
      stopReading();
      return;
    }

    if (!text.trim()) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setSpeaking(true);

    try {
      const blob = await requestSpeech(text, lang, controller.signal);
      if (controller.signal.aborted) return;

      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        setSpeaking(false);
        audioRef.current = null;
        URL.revokeObjectURL(url);
        if (objectUrlRef.current === url) objectUrlRef.current = null;
      };
      audio.onerror = () => {
        setSpeaking(false);
        setError('tts');
        URL.revokeObjectURL(url);
        if (objectUrlRef.current === url) objectUrlRef.current = null;
      };
      await audio.play();
    } catch {
      if (!controller.signal.aborted) {
        setSpeaking(false);
        setError('tts');
      }
    }
  }, [lang, speaking, stopReading, text]);

  const toggleListening = useCallback(() => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const Recognition = getRecognitionConstructor();
    if (!Recognition || !onTranscript) {
      setError('stt');
      return;
    }

    try {
      const recognition = new Recognition();
      recognition.lang = lang;
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        const last = event.results[event.results.length - 1];
        const transcript = last?.[0]?.transcript?.trim();
        if (transcript) onTranscript(transcript);
      };
      recognition.onerror = () => {
        setListening(false);
        setError('stt');
      };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
      setError(null);
    } catch {
      setError('stt');
    }
  }, [lang, listening, onTranscript]);

  useEffect(() => () => {
    abortRef.current?.abort();
    recognitionRef.current?.stop();
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
  }, []);

  return (
    <div className={`voice-controls${compact ? ' voice-controls--compact' : ''}`}>
      <button
        type="button"
        className="voice-button"
        onClick={() => void toggleReading()}
        disabled={!text.trim()}
        aria-label={speaking ? t('action.stopReading') : t('action.readAloud')}
        title={speaking ? t('action.stopReading') : t('action.readAloud')}
      >
        {speaking ? <Square size={14} /> : <Volume2 size={14} />}
        {!compact && <span>{speaking ? t('action.stopReading') : t('action.readAloud')}</span>}
      </button>
      {onTranscript && (
        <button
          type="button"
          className={`voice-button${listening ? ' is-listening' : ''}`}
          onClick={toggleListening}
          aria-label={listening ? t('action.stopListening') : t('action.listen')}
          aria-pressed={listening}
          title={listening ? t('status.listening') : t('action.listen')}
        >
          {listening ? <MicOff size={14} /> : <Mic size={14} />}
          {!compact && <span>{listening ? t('action.stopListening') : t('action.listen')}</span>}
        </button>
      )}
      {error && (
        <span className="voice-error" role="status">
          {t(error === 'stt' ? 'message.sttUnsupported' : 'message.ttsError')}
        </span>
      )}
    </div>
  );
}
