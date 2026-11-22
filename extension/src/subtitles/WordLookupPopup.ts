import type { LookupWord, WordLookupResult, WordSelection } from "../shared/wordLookup";
import type { SaveWord } from "../shared/vocabulary";
import type { SubtitleCue } from "./models";

const partOfSpeechLabels: Record<string, string> = {
  ADJ: "Adjective", ADP: "Adposition", ADV: "Adverb", AUX: "Auxiliary verb",
  CCONJ: "Coordinating conjunction", DET: "Determiner", INTJ: "Interjection",
  NOUN: "Noun", NUM: "Numeral", PART: "Particle", PRON: "Pronoun",
  PROPN: "Proper noun", SCONJ: "Subordinating conjunction", VERB: "Verb",
};

const grammarLabels: Record<string, Record<string, string>> = {
  Case: { Nom: "nominative", Acc: "accusative", Dat: "dative", Gen: "genitive" },
  Gender: { Masc: "masculine", Fem: "feminine", Neut: "neuter" },
  Mood: { Ind: "indicative", Imp: "imperative", Sub: "subjunctive" },
  Number: { Sing: "singular", Plur: "plural" },
  Tense: { Pres: "present", Past: "past" },
  VerbForm: { Fin: "finite", Inf: "infinitive", Part: "participle" },
};

export class WordLookupPopup {
  private dialog: HTMLElement | null = null;
  private trigger: HTMLButtonElement | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly lookup: LookupWord,
    private readonly saveWord?: SaveWord,
  ) {}

  open(trigger: HTMLButtonElement, selection: WordSelection, cue: SubtitleCue): void {
    this.close();
    const documentRef = this.host.ownerDocument;
    const dialog = documentRef.createElement("section");
    dialog.className = "linguaplay-word-lookup";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-label", `German word lookup for ${trigger.textContent}`);
    const header = documentRef.createElement("header");
    const word = documentRef.createElement("strong");
    word.textContent = trigger.textContent;
    const close = documentRef.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.addEventListener("click", () => this.close(true));
    const actions = documentRef.createElement("div");
    actions.className = "linguaplay-word-lookup__actions";
    actions.append(close);
    header.append(word, actions);
    const output = documentRef.createElement("div");
    output.className = "linguaplay-word-lookup__result";
    output.setAttribute("aria-live", "polite");
    output.textContent = "Looking up word…";
    dialog.append(header, output);
    dialog.addEventListener("click", (event) => event.stopPropagation());
    dialog.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") this.close(true);
    });
    this.dialog = dialog;
    this.trigger = trigger;
    trigger.setAttribute("aria-expanded", "true");
    this.host.append(dialog);
    close.focus({ preventScroll: true });

    void this.lookup(selection).then((result) => {
      if (dialog !== this.dialog) return;
      showResult(output, result);
      const saveWord = this.saveWord;
      if (saveWord) this.addSaveAction(dialog, actions, output, () => saveWord(selection, result, cue));
    }).catch((error: unknown) => {
      if (dialog === this.dialog) {
        output.textContent = error instanceof Error ? error.message : "Local word lookup failed.";
      }
    });
  }

  private addSaveAction(
    dialog: HTMLElement,
    actions: HTMLElement,
    output: HTMLElement,
    saveWord: () => Promise<void>,
  ): void {
    const save = dialog.ownerDocument.createElement("button");
    save.type = "button";
    save.textContent = "Save word";
    const status = dialog.ownerDocument.createElement("p");
    status.setAttribute("role", "status");
    status.className = "linguaplay-word-lookup__save-status";
    save.addEventListener("click", async () => {
      save.disabled = true;
      status.textContent = "Saving…";
      try {
        await saveWord();
        status.textContent = "Saved to vocabulary.";
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : "Could not save the word.";
        save.disabled = false;
      }
    });
    actions.prepend(save);
    dialog.insertBefore(status, output);
  }

  close(restoreFocus = false): void {
    this.dialog?.remove();
    this.dialog = null;
    this.trigger?.setAttribute("aria-expanded", "false");
    if (restoreFocus) this.trigger?.focus({ preventScroll: true });
    this.trigger = null;
  }
}

function showResult(output: HTMLElement, result: WordLookupResult): void {
  const documentRef = output.ownerDocument;
  output.replaceChildren();
  const addLine = (label: string, value: string) => {
    const row = documentRef.createElement("p");
    const term = documentRef.createElement("strong");
    term.textContent = `${label} `;
    row.append(term, value);
    output.append(row);
  };

  if (result.lemma) addLine("Dictionary form", result.lemma);
  if (result.part_of_speech) {
    addLine("Part of speech", partOfSpeechLabels[result.part_of_speech] ?? result.part_of_speech);
  }
  const morphology = Object.entries(result.morphology).map(([key, value]) => {
    const label = key === "VerbForm" ? "Verb form" : key;
    return `${label} ${grammarLabels[key]?.[value] ?? value}`;
  });
  if (morphology.length) addLine("Grammar", morphology.join(" · "));
  if (!result.lemma) addLine("Grammar", "Analysis unavailable for this word.");
  if (result.meanings.length) {
    addLine(result.meaning_source === "freedict" ? "Meanings from FreeDict" : "Machine translation",
      result.meanings.join(" · "));
  } else {
    addLine("Meaning", "No local meaning found.");
  }
}
