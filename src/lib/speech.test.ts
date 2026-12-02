import { describe, expect, it } from "vitest";
import { chunkForSpeech, cleanForSpeech, pickBestVoice, resolveSpeechLanguage } from "./speech";

describe("assistant speech language", () => {
  it("automatically selects Hindi for Devanagari replies", () => {
    expect(resolveSpeechLanguage("आपका परिणाम पास है।", "auto")).toBe("hi-IN");
  });

  it("automatically selects Indian English for Latin-script replies", () => {
    expect(resolveSpeechLanguage("You are likely to pass.", "auto")).toBe("en-IN");
  });

  it("honours a manual language choice", () => {
    expect(resolveSpeechLanguage("आपका परिणाम पास है।", "en")).toBe("en-IN");
    expect(resolveSpeechLanguage("You passed.", "hi")).toBe("hi-IN");
  });
});

describe("assistant speech cleanup and playback chunks", () => {
  it("keeps link labels but removes URLs and markdown", () => {
    expect(cleanForSpeech("**NCERT** [Maths book](https://ncert.nic.in/book)")).toBe(
      "NCERT Maths book",
    );
  });

  it("splits long replies into non-empty bounded utterances", () => {
    const chunks = chunkForSpeech("यह पहला वाक्य है। यह दूसरा वाक्य है। ".repeat(20), 100);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((chunk) => chunk.length > 0 && chunk.length <= 100)).toBe(true);
  });
});

describe("assistant voice selection", () => {
  const voices = [
    { name: "Microsoft Swara Online (Natural)", lang: "hi-IN", localService: false },
    { name: "Microsoft Madhur Online (Natural)", lang: "hi-IN", localService: false },
    { name: "Google US English", lang: "en-US", localService: false },
  ];

  it("chooses a natural Hindi female voice for a female persona", () => {
    expect(pickBestVoice(voices, "hi-IN", "female")?.name).toContain("Swara");
  });

  it("chooses a natural Hindi male voice for a male persona", () => {
    expect(pickBestVoice(voices, "hi-IN", "male")?.name).toContain("Madhur");
  });
});
