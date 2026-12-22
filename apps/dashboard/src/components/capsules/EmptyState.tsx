import { Zap } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description: string;
}

export function EmptyState({ title, description }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-input px-6 py-20 text-center">
      <Zap className="h-8 w-8 text-spark" aria-hidden="true" />
      <h3 className="mt-4 text-lg font-bold text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
    </div>
  );
}
