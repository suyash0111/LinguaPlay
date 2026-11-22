import type { SubtitleAppearance } from "../subtitles/models";

type AppearanceField = {
  [Key in keyof SubtitleAppearance]-?: {
    key: Key;
    label: string;
    options: ReadonlyArray<readonly [NonNullable<SubtitleAppearance[Key]>, string]>;
  };
}[keyof SubtitleAppearance];

const fields: AppearanceField[] = [
  {
    key: "fontSize",
    label: "Font size",
    options: [["auto", "Auto"], ["small", "Small"], ["large", "Large"]],
  },
  {
    key: "fontWeight",
    label: "Font weight",
    options: [["default", "Default"], ["regular", "Regular"], ["bold", "Bold"]],
  },
  {
    key: "position",
    label: "Vertical position",
    options: [["bottom", "Bottom"], ["middle", "Middle"], ["top", "Top"]],
  },
  {
    key: "background",
    label: "Background",
    options: [["dark", "Dark"], ["dim", "Faint"], ["solid", "Solid"], ["none", "None"]],
  },
  {
    key: "lineSpacing",
    label: "Line spacing",
    options: [["standard", "Standard"], ["compact", "Compact"], ["wide", "Wide"]],
  },
  {
    key: "lineOrder",
    label: "Line order",
    options: [["original-first", "Original first"], ["translation-first", "Translation first"]],
  },
];

interface Props {
  appearance: SubtitleAppearance;
  disabled: boolean;
  onChange: (changes: SubtitleAppearance) => void;
}

export function SubtitleAppearanceControls({ appearance, disabled, onChange }: Props) {
  return (
    <details className="subtitle-appearance">
      <summary>Subtitle appearance</summary>
      <div className="subtitle-appearance__fields">
        {fields.map(({ key, label, options }) => (
          <label className="subtitle-display" key={key}>
            <span>{label}</span>
            <select
              disabled={disabled}
              value={appearance[key] ?? options[0][0]}
              onChange={(event) => onChange({ [key]: event.currentTarget.value })}
            >
              {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>
          </label>
        ))}
      </div>
    </details>
  );
}
