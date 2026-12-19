import type { ConversationMessage } from '@contextbridge/shared';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

function formatTranscriptForPrompt(messages: ConversationMessage[]): {
  earlierContext: string;
  activeEnding: string;
} {
  // Always give full fidelity to the latest turns so the active topic and stopping point
  // are never truncated or overshadowed by earlier unrelated topics.
  const tailCount = Math.min(8, messages.length);
  const tailMessages = messages.slice(-tailCount);
  const headMessages = messages.slice(0, Math.max(0, messages.length - tailCount));

  const formatLine = (m: ConversationMessage, maxChars: number) =>
    `[${m.sequenceNumber} ${m.role.toUpperCase()}]: ${m.content.slice(0, maxChars)}`;

  const activeEnding = tailMessages.map((m) => formatLine(m, 3500)).join('\n\n');

  if (headMessages.length === 0) {
    return { earlierContext: '(None — this is the entire conversation.)', activeEnding };
  }

  const headFormatted = headMessages.map((m) => formatLine(m, 900));
  const fullHead = headFormatted.join('\n\n');
  if (fullHead.length <= 18000) {
    return { earlierContext: fullHead, activeEnding };
  }

  const startPart = headFormatted.slice(0, Math.min(10, headFormatted.length)).join('\n\n');
  const nearTailPart = headFormatted.slice(-10).join('\n\n');
  return {
    earlierContext: `${startPart}\n\n[... middle turns omitted for length ...]\n\n${nearTailPart}`,
    activeEnding,
  };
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

  const { earlierContext, activeEnding } = formatTranscriptForPrompt(messages);
  const instruction = `You are ContextBridge. Your job is to convert the conversation below (titled "${title}") into a single, accurate, first-person continuation prompt that the user can paste into another AI assistant to continue from the EXACT point where they stopped.

CRITICAL ACCURACY RULES:
1. FOCUS ON THE ACTIVE / LATEST TOPIC FIRST: Read the "LATEST TURNS (ACTIVE STOPPING POINT)" section with highest priority.
2. HANDLE TOPIC SWITCHES PROPERLY:
   - If the conversation is ONE continuous topic (for example, a multi-day study plan or single coding project), summarize the overall goal, what has already been completed in sequence, user preferences, and the exact next topic/step.
   - If the user SWITCHED to a different topic in the latest turns, make THAT NEW/CURRENT topic the main subject of the continuation prompt. Do NOT let an older unrelated topic take over the prompt, and NEVER dismiss or claim the latest topic was "dropped".
3. NO HALLUCINATIONS OR CROSS-TOPIC MIXING:
   - Only state facts that explicitly appear in the transcript.
   - Keep exact company names, proper nouns, numbers, dates, and terms verbatim (for example, do NOT reinterpret a company/org "entity" as a "database entity" just because an earlier message mentioned a software project).
   - Never say the user "dropped" or "ignored" a topic unless they literally said so.
4. MULTILINGUAL SUPPORT:
   - Messages may be in English, Telugu, Hindi, or mixed-language (e.g., Telugu + English). Understand them accurately. Write the continuation prompt in clear English (preserving exact Telugu/mixed phrases only when quoting a term or matching the user's preferred reply language).
5. EXACT STOPPING POINT:
   - Clearly include the user's final unanswered question or exact next request so the destination AI can immediately answer or continue it.
6. STYLE:
   - First person ("I am...", "We already covered...", "Please help me with...").
   - Clean, concise, readable paragraphs — NOT a Markdown report with # headings or bullet checklists.
   - Do NOT include old code snippets unless the user is actively debugging that exact snippet in the latest turns.
   - Output ONLY the final continuation prompt text.

EARLIER CONVERSATION HISTORY (for background only — may contain a previous topic):
${earlierContext}

LATEST TURNS (ACTIVE STOPPING POINT — highest priority):
${activeEnding}`;

  try {
    const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(trimmedKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: instruction }] }],
        generationConfig: {
          temperature: 0.1,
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
