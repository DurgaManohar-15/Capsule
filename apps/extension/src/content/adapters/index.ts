import { ChatGPTAdapter } from './chatgpt';
import { ClaudeAdapter } from './claude';
import { CopilotAdapter } from './copilot';
import { DeepSeekAdapter } from './deepseek';
import { GeminiAdapter } from './gemini';
import { GenericWebAdapter } from './generic';
import { GrokAdapter } from './grok';
import { PerplexityAdapter } from './perplexity';
import type { PlatformAdapter } from './types';

/** Order matters: the generic adapter accepts every page and must stay last. */
const ADAPTERS: readonly PlatformAdapter[] = [
  new ChatGPTAdapter(),
  new GeminiAdapter(),
  new ClaudeAdapter(),
  new CopilotAdapter(),
  new PerplexityAdapter(),
  new DeepSeekAdapter(),
  new GrokAdapter(),
  new GenericWebAdapter(),
];

export function findAdapter(url: string): PlatformAdapter | null {
  return ADAPTERS.find((adapter) => adapter.matchesUrl(url)) ?? null;
}
