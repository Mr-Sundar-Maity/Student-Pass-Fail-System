type AiMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

const MAX_RETRIES = 2;
const RETRY_DELAYS_MS = [400, 1_000] as const;
const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"] as const;

function retryDelay(response: Response, retryIndex: number): number {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const retryAt = Number.isFinite(seconds)
      ? Date.now() + seconds * 1_000
      : Date.parse(retryAfter);
    if (Number.isFinite(retryAt)) {
      return Math.min(3_000, Math.max(0, retryAt - Date.now()));
    }
  }

  return (RETRY_DELAYS_MS[retryIndex] ?? 1_000) + Math.floor(Math.random() * 200);
}

export async function generateAiText(
  messages: AiMessage[],
  options: { json?: boolean; maxTokens?: number } = {},
): Promise<string> {
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");

  const systemInstruction = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .join("\n\n");
  const contents = messages
    .filter((message) => message.role !== "system")
    .map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    }));

  const body = JSON.stringify({
    systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: options.maxTokens ?? 2048,
      ...(options.json ? { responseMimeType: "application/json" } : {}),
    },
  });

  let response: Response | undefined;
  let selectedModel: (typeof MODELS)[number] = MODELS[0];
  for (const [modelIndex, model] of MODELS.entries()) {
    selectedModel = model;
    const retries = modelIndex === 0 ? MAX_RETRIES : 0;

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body,
        },
      );

      if (response.ok || response.status !== 503 || attempt === retries) break;

      const delay = retryDelay(response, attempt);
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    if (response?.ok || response?.status !== 503) break;
  }

  if (!response?.ok) {
    throw new Error(
      `Gemini API request failed (${response?.status ?? "no response"}) on ${selectedModel}.`,
    );
  }

  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
}
