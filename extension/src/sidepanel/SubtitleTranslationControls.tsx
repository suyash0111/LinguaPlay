import { languageNames, oppositeLanguage, type TranslationLanguage } from "../shared/translation";
import type { SubtitleSessionStatus } from "../subtitles/SubtitleSession";

interface Props {
  status: SubtitleSessionStatus;
  translating: boolean;
  onSourceChange: (id: string, source: TranslationLanguage) => void;
  onTranslate: (id: string) => void;
  error?: string;
}

export function SubtitleTranslationControls({ status, translating, onSourceChange, onTranslate, error }: Props) {
  const { translationId, translationSource, translatedCueCount } = status;
  if (!translationId) return null;
  const target = translationSource ? languageNames[oppositeLanguage(translationSource)] : undefined;

  return (
    <>
      <label className="subtitle-display">
        <span>Original caption language</span>
        <select value={translationSource ?? ""} onChange={(event) => {
          const source = event.currentTarget.value;
          if (source === "de" || source === "en") onSourceChange(translationId, source);
        }}>
          <option value="" disabled>Choose German or English</option>
          <option value="de">German</option>
          <option value="en">English</option>
        </select>
      </label>
      {target && !translatedCueCount && (
        <div className="controls controls--single">
          <button disabled={translating} onClick={() => onTranslate(translationId)}>
            {translating ? `Adding ${target} subtitles…` : `Add ${target} subtitles`}
          </button>
        </div>
      )}
      {target && translatedCueCount && (
        <p className="notice" role="status">{target} subtitles added locally.</p>
      )}
      {error && <p className="notice" role="status">{error}</p>}
    </>
  );
}
