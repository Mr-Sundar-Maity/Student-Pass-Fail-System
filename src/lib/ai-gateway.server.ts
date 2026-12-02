import { generateChatCompletion } from "@lovable.dev/ai-gateway";

type AiMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export async function generateAiText(
  messages: AiMessage[],
  options: { json?: boolean; maxTokens?: number } = {},
): Promise<string> {
  const response = await generateChatCompletion({
    model: "google/gemini-3.8-flash",
    messages,
    temperature: 0.7,
    max_tokens: options.maxTokens ?? 2048,
    ...(options.json ? { response_format: { type: "json_object" as const } } : {}),
  });

  return response.choices[0]?.message.content ?? "";
}
