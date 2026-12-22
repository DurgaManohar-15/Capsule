export type AIPlatform =
  | 'chatgpt'
  | 'gemini'
  | 'claude'
  | 'copilot'
  | 'perplexity'
  | 'deepseek'
  | 'grok'
  | 'other';

export interface PlatformInfo {
  id: AIPlatform;
  name: string;
  shortName: string;
  domains: readonly string[];
  accentColor: string;
}

export const SUPPORTED_PLATFORMS: Record<AIPlatform, PlatformInfo> = {
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    shortName: 'ChatGPT',
    domains: ['chatgpt.com', 'chat.openai.com'],
    accentColor: '#10A37F',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    domains: ['gemini.google.com'],
    accentColor: '#465FFF',
  },
  claude: {
    id: 'claude',
    name: 'Claude',
    shortName: 'Claude',
    domains: ['claude.ai'],
    accentColor: '#D97706',
  },
  copilot: {
    id: 'copilot',
    name: 'Microsoft Copilot',
    shortName: 'Copilot',
    domains: ['copilot.microsoft.com', 'copilot.com', 'm365.cloud.microsoft'],
    accentColor: '#0284C7',
  },
  perplexity: {
    id: 'perplexity',
    name: 'Perplexity',
    shortName: 'Perplexity',
    domains: ['perplexity.ai', 'www.perplexity.ai'],
    accentColor: '#0D9488',
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    shortName: 'DeepSeek',
    domains: ['chat.deepseek.com'],
    accentColor: '#4F46E5',
  },
  grok: {
    id: 'grok',
    name: 'Grok',
    shortName: 'Grok',
    domains: ['grok.com'],
    accentColor: '#1E293B',
  },
  other: {
    id: 'other',
    name: 'Other AI Tool',
    shortName: 'Other AI',
    domains: ['poe.com', 'chat.mistral.ai', 'huggingface.co'],
    accentColor: '#64748B',
  },
};

export function detectPlatformFromUrl(url: string): AIPlatform | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    for (const platform of Object.values(SUPPORTED_PLATFORMS)) {
      if (platform.domains.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
        return platform.id;
      }
    }
    return null;
  } catch {
    return null;
  }
}
