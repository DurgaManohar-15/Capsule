import type { ConversationMessage } from '@contextbridge/shared';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

function formatTranscriptForPrompt(messages: ConversationMessage[]): string {
  // Keep within a safe character budget while always preserving the start and end of the chat
  const formatted = messages.map(
    (m) => `[${m.sequenceNumber} ${m.role.toUpperCase()}]: ${m.content.slice(0, 1200)}`,
  );
  const full = formatted.join('\n\n');
  if (full.length <= 28000) return full;

  const head = formatted.slice(0, Math.min(12, formatted.length)).join('\n\n');
  const tail = formatted.slice(-18).join('\n\n');
  return `${head}\n\n[... middle turns omitted for length ...]\n\n${tail}`;
}

/**
 * Optionally refines the continuation prompt using the user's own Gemini API key.
 * Returns null if the request fails so the rule-based prompt is always preserved.
 */
export async function generateGeminiContinuationPrompt(
  apiKey: string,
  title: string,
  messages: ConversationMessage[],
): Promise<string | null> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey || messages.length === 0) return null;

  const transcript = formatTranscriptForPrompt(messages);
  const instruction = `You are ContextBridge. Convert the conversation transcript below (titled "${title}") into a single, natural, first-person continuation prompt that the user can paste into another AI assistant to continue seamlessly.

Rules:
- Write in first person ("I am...", "We started with...", "My next topic is...").
- Write as clean, readable paragraphs — NOT a Markdown report with # headings or bullet checklists.
- Cover: (1) who the user is / their overall goal, (2) what topics/days/work have already been completed from the start of the chat, (3) any user preferences (e.g., simple English, beginner-friendly, step-by-step, interview questions, MCQs, dry runs), and (4) the exact stopping point and next topic/action to continue in sequence.
- Do NOT include old code snippets unless the user is actively debugging a specific snippet at the very end.
- Output ONLY the final continuation prompt text.

Transcript:
${transcript}`;

  try {
    const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(trimmedKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: instruction }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1024,
        },
      }),
    });

    if (!response.ok) return null;

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text && text.length > 20 ? text : null;
  } catch {
    return null;
  }
}
