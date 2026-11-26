import { useCallback } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { collectPageText } from '../a11y/collectPageText';
import { useSpeechPlayer } from '../hooks/useSpeechPlayer';

export default function PageReader({ lang }: { lang: string }) {
  const { t } = useTranslation();
  const { speaking, error, play, stop, clearError } = useSpeechPlayer();

  const toggle = useCallback(() => {
    if (speaking) {
      stop();
      return;
    }
    clearError();
    void play(collectPageText(), lang);
  }, [clearError, lang, play, speaking, stop]);

  const label = speaking ? t('action.stopReadingPage') : t('action.readPage');

  return (
    <div className="page-reader" data-page-read-ignore>
      <button
        type="button"
        className={`page-reader-button${speaking ? ' is-reading' : ''}`}
        onClick={toggle}
        aria-pressed={speaking}
        aria-label={label}
        title={label}
      >
        {speaking ? <Square size={15} /> : <Volume2 size={15} />}
        <span>{label}</span>
      </button>
      {error && <span className="voice-error" role="status">{t('message.ttsError')}</span>}
    </div>
  );
}
