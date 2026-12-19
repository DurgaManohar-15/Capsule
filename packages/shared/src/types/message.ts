export type MessageRole = 'user' | 'assistant' | 'system';

export interface CodeSnippet {
  language: string;
  code: string;
  explanation?: string;
}

export interface ConversationMessage {
  id: string;
  role: MessageRole;
  content: string;
  sequenceNumber: number;
  codeSnippets?: CodeSnippet[];
  timestamp?: string;
}
