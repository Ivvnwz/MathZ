import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Square, Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSpeechPlayer } from '../hooks/useSpeechPlayer';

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
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<'tts' | 'stt' | null>(null);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const { speaking, error: speechError, play, stop, clearError } = useSpeechPlayer();

  const toggleReading = useCallback(() => {
    if (speaking) {
      stop();
      return;
    }

    if (!text.trim()) return;
    clearError();
    void play(text, lang);
  }, [clearError, lang, play, speaking, stop, text]);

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

  useEffect(() => () => recognitionRef.current?.stop(), []);

  const activeError = error ?? (speechError ? 'tts' : null);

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
      {activeError && (
        <span className="voice-error" role="status">
          {t(activeError === 'stt' ? 'message.sttUnsupported' : 'message.ttsError')}
        </span>
      )}
    </div>
  );
}
