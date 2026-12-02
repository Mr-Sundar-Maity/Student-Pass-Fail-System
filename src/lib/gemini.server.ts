type AiMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

const MAX_RETRIES = 2;
const RETRY_DELAYS_MS = [400, 1_000] as const;
const MAX_INLINE_RETRY_DELAY_MS = 3_000;
const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"] as const;

function parseDelay(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const secondsValue = Number(value);
  if (Number.isFinite(secondsValue)) return Math.max(0, secondsValue * 1_000);

  const duration = /^(\d+(?:\.\d+)?)s$/i.exec(value)?.[1];
  if (duration !== undefined) return Number(duration) * 1_000;

  const retryAt = Date.parse(value);
  return Number.isFinite(retryAt) ? Math.max(0, retryAt - Date.now()) : undefined;
}

async function retryDelay(response: Response, retryIndex: number): Promise<number | null> {
  const headerDelay = parseDelay(response.headers.get("retry-after") ?? undefined);
  let bodyDelay: number | undefined;
  if (headerDelay === undefined) {
    const error = (await response
      .clone()
      .json()
      .catch(() => null)) as {
      error?: { message?: string; details?: { retryDelay?: string }[] };
    } | null;
    const retryInfo = error?.error?.details?.find((detail) => detail.retryDelay)?.retryDelay;
    bodyDelay = parseDelay(retryInfo);
    if (bodyDelay === undefined) {
      const retryMessage = /Please retry in\s+(\d+(?:\.\d+)?)s/i.exec(
        error?.error?.message ?? "",
      )?.[1];
      if (retryMessage !== undefined) bodyDelay = Number(retryMessage) * 1_000;
    }
  }

  const explicitDelay = headerDelay ?? bodyDelay;
  if (explicitDelay !== undefined) {
    return explicitDelay <= MAX_INLINE_RETRY_DELAY_MS ? explicitDelay : null;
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

      const shouldRetry = response.status === 503 || response.status === 429;
      const maxRetries = response.status === 429 ? Math.min(retries, 1) : retries;
      if (response.ok || !shouldRetry || attempt === maxRetries) break;

      const delay = await retryDelay(response, attempt);
      if (delay === null) break;
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    if (response?.ok || (response?.status !== 503 && response?.status !== 429)) break;
    if (modelIndex < MODELS.length - 1) await response.body?.cancel();
  }

  if (!response?.ok) {
    const error = (await response
      ?.clone()
      .json()
      .catch(() => null)) as { error?: { status?: string; message?: string } } | null;
    const providerReason = [error?.error?.status, error?.error?.message]
      .filter(Boolean)
      .join(": ")
      .slice(0, 300);
    throw new Error(
      `Gemini API request failed (${response?.status ?? "no response"}) on ${selectedModel}.${providerReason ? ` ${providerReason}` : ""}`,
    );
  }

  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
}
