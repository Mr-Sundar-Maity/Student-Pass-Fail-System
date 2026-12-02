export type SpeechLanguagePreference = "auto" | "hi" | "en";
export type VoiceGender = "female" | "male";
export type VoiceLike = Pick<SpeechSynthesisVoice, "name" | "lang" | "localService">;

const DEVANAGARI = /[\u0900-\u097F]/;
const FEMALE =
  /female|woman|swara|heera|kalpana|neerja|zira|samantha|victoria|karen|moira|tessa|veena|lekha|susan|hazel|aria|jenny|sonia|natasha|google (हिन्दी|hindi|uk english female|us english)/i;
const MALE =
  /\bmale\b|\bman\b|madhur|hemant|ravi|prabhat|david|mark|daniel|alex|fred|rishi|george|guy|ryan|uk english male/i;
const HIGH_QUALITY = /natural|neural|online/i;

export function resolveSpeechLanguage(
  text: string,
  preference: SpeechLanguagePreference,
): "hi-IN" | "en-IN" {
  if (preference === "hi") return "hi-IN";
  if (preference === "en") return "en-IN";
  return DEVANAGARI.test(text) ? "hi-IN" : "en-IN";
}

/** Turn markdown into comfortable spoken text without reading links or formatting symbols. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/```(?:[\w-]+)?\n?/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/[*_`~>|[\]]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Short utterances avoid long-text cutoffs in browser speech engines. */
export function chunkForSpeech(text: string, maxLength = 220): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const sentences = clean
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const chunks: string[] = [];

  for (const sentence of sentences) {
    let remaining = sentence;
    while (remaining.length > maxLength) {
      const space = remaining.lastIndexOf(" ", maxLength);
      const cut = space >= Math.floor(maxLength / 2) ? space : maxLength;
      chunks.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    if (!remaining) continue;
    const previous = chunks[chunks.length - 1];
    if (previous && previous.length + remaining.length + 1 <= maxLength) {
      chunks[chunks.length - 1] = `${previous} ${remaining}`;
    } else {
      chunks.push(remaining);
    }
  }
  return chunks;
}

function voiceScore(
  voice: VoiceLike,
  language: "hi-IN" | "en-IN",
  gender: VoiceGender,
  preferred?: RegExp,
): number {
  const name = voice.name;
  const exactLanguage = voice.lang.toLowerCase() === language.toLowerCase();
  const sameLanguage = voice.lang.toLowerCase().startsWith(language.slice(0, 2));
  const female = FEMALE.test(name);
  const male = !female && MALE.test(name);
  let score = exactLanguage ? 100 : sameLanguage ? 55 : 0;

  if ((gender === "female" && female) || (gender === "male" && male)) score += 35;
  if ((gender === "female" && male) || (gender === "male" && female)) score -= 60;
  if (preferred?.test(name)) score += 28;
  if (HIGH_QUALITY.test(name)) score += 24;
  if (/google|microsoft/i.test(name)) score += 10;
  if (voice.localService) score += 1;
  return score;
}

/** Prefer Indian, natural/neural voices, then match the selected persona and gender. */
export function pickBestVoice(
  voices: VoiceLike[],
  language: "hi-IN" | "en-IN",
  gender: VoiceGender,
  preferred?: RegExp,
): VoiceLike | undefined {
  if (voices.length === 0) return undefined;
  const exact = voices.filter((voice) => voice.lang.toLowerCase() === language.toLowerCase());
  const sameLanguage = voices.filter((voice) =>
    voice.lang.toLowerCase().startsWith(language.slice(0, 2)),
  );
  const pool = exact.length > 0 ? exact : sameLanguage.length > 0 ? sameLanguage : voices;
  return [...pool].sort(
    (a, b) =>
      voiceScore(b, language, gender, preferred) - voiceScore(a, language, gender, preferred),
  )[0];
}
