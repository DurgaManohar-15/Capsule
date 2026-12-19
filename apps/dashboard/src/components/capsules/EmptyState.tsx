import { Layers, Puzzle } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description: string;
}

export function EmptyState({ title, description }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 py-14 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
        <Layers className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>
      <div className="mt-5 flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
        <Puzzle className="h-3.5 w-3.5 text-primary" />
        <span>
          Capture conversations from ChatGPT, Gemini, or Claude using the ContextBridge Chrome extension, or import a capsule JSON file above.
        </span>
      </div>
    </div>
  );
}
