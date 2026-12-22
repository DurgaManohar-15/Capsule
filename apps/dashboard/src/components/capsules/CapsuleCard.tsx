import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  MoreHorizontal,
  Pencil,
  SlidersHorizontal,
  Star,
  Trash2,
} from 'lucide-react';
import type { ContextCapsule } from '@contextbridge/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { PlatformBadge } from '@/components/capsules/PlatformBadge';
import { downloadJson, downloadMarkdown } from '@/lib/download';
import { cn } from '@/lib/utils';

interface CapsuleCardProps {
  capsule: ContextCapsule;
  onSelect: (id: string) => void;
  onUsed: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}

export function CapsuleCard({
  capsule,
  onSelect,
  onUsed,
  onToggleFavorite,
  onRename,
  onDelete,
}: CapsuleCardProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(capsule.title);
  const [copied, setCopied] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const description =
    capsule.summary.originalObjective ||
    capsule.summary.currentProgress ||
    capsule.messages[0]?.content.slice(0, 120) ||
    'No summary details added yet.';

  const savedAt = new Date(capsule.updatedAt).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  const handleCopyContinuation = async () => {
    if (!capsule.continuationPrompt) return;
    await navigator.clipboard.writeText(capsule.continuationPrompt);
    setCopied(true);
    onUsed(capsule.id);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveRename = () => {
    if (draftTitle.trim() && draftTitle.trim() !== capsule.title) {
      onRename(capsule.id, draftTitle);
    }
    setIsRenaming(false);
  };

  return (
    <Card className="edge-light flex flex-col rounded-2xl">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <PlatformBadge platform={capsule.sourcePlatform} />
              {capsule.status !== 'active' && (
                <Badge
                  variant={capsule.status === 'completed' ? 'success' : 'secondary'}
                  className="capitalize"
                >
                  {capsule.status}
                </Badge>
              )}
            </div>

            {isRenaming ? (
              <div className="flex items-center gap-1.5 pt-1">
                <Input
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveRename();
                    if (e.key === 'Escape') {
                      setDraftTitle(capsule.title);
                      setIsRenaming(false);
                    }
                  }}
                  className="h-7 text-sm"
                  autoFocus
                />
                <Button size="sm" className="h-7 px-2" onClick={handleSaveRename}>
                  Save
                </Button>
              </div>
            ) : (
              <CardTitle className="pt-1 text-base font-bold leading-snug">
                <button
                  type="button"
                  onClick={() => onSelect(capsule.id)}
                  className="line-clamp-2 text-left hover:text-spark"
                >
                  {capsule.title}
                </button>
              </CardTitle>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => onToggleFavorite(capsule.id)}
              aria-label={capsule.isFavorite ? 'Remove favorite' : 'Add favorite'}
            >
              <Star
                className={cn(
                  'h-3.5 w-3.5',
                  capsule.isFavorite
                    ? 'fill-warning text-warning'
                    : 'text-muted-foreground',
                )}
              />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="More options">
                  <MoreHorizontal className="h-4 w-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onSelect(capsule.id)}>
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Edit Context
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setDraftTitle(capsule.title);
                    setIsRenaming(true);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => downloadJson(capsule)}>
                  <Download className="h-3.5 w-3.5" />
                  Export JSON
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => downloadMarkdown(capsule)}>
                  <FileText className="h-3.5 w-3.5" />
                  Export Markdown
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => setConfirmingDelete(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex-1 pb-5">
        <p className="line-clamp-2 text-[13.5px] leading-relaxed text-muted-foreground">
          {description}
        </p>
        {capsule.summary.nextAction && (
          <p className="mt-3 line-clamp-2 text-[13.5px] leading-relaxed text-foreground">
            <span className="font-semibold">Next: </span>
            {capsule.summary.nextAction}
          </p>
        )}
      </CardContent>

      {confirmingDelete && (
        <div
          role="alertdialog"
          aria-label={`Delete ${capsule.title}`}
          className="flex items-center justify-between gap-2 border-t border-border bg-destructive/10 px-5 py-2.5 text-[13px] font-medium"
        >
          <span>Delete this capsule?</span>
          <span className="flex gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => setConfirmingDelete(false)}
              autoFocus
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="h-7 text-xs"
              onClick={() => onDelete(capsule.id)}
            >
              Delete
            </Button>
          </span>
        </div>
      )}

      <CardFooter className="justify-between gap-3">
        <span className="truncate text-[13px] text-muted-foreground">
          {capsule.messageCount} messages, {savedAt}
        </span>
        <Button
          size="sm"
          variant="default"
          className="h-9 shrink-0 rounded-lg px-3.5 text-[13px]"
          onClick={handleCopyContinuation}
          disabled={!capsule.continuationPrompt}
        >
          {copied ? (
            <>
              <Check className="h-3 w-3" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy prompt
            </>
          )}
        </Button>
      </CardFooter>
    </Card>
  );
}
