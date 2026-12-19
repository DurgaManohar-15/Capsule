import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  FileText,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  SlidersHorizontal,
  Star,
  Trash2,
} from 'lucide-react';
import { exportCapsuleToMarkdown, type ContextCapsule } from '@contextbridge/shared';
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
import { cn } from '@/lib/utils';

interface CapsuleCardProps {
  capsule: ContextCapsule;
  onSelect: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}

export function CapsuleCard({
  capsule,
  onSelect,
  onToggleFavorite,
  onRename,
  onDelete,
}: CapsuleCardProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(capsule.title);
  const [copied, setCopied] = useState(false);

  const description =
    capsule.summary.originalObjective ||
    capsule.summary.currentProgress ||
    capsule.messages[0]?.content.slice(0, 120) ||
    'No summary details added yet.';

  const formattedDate = new Date(capsule.updatedAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(capsule, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${capsule.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'capsule'}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleExportMarkdown = () => {
    const md = exportCapsuleToMarkdown(capsule);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${capsule.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'capsule'}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyContinuation = async () => {
    if (!capsule.continuationPrompt) return;
    await navigator.clipboard.writeText(capsule.continuationPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveRename = () => {
    if (draftTitle.trim() && draftTitle.trim() !== capsule.title) {
      onRename(capsule.id, draftTitle);
    }
    setIsRenaming(false);
  };

  return (
    <Card className="flex flex-col justify-between transition-colors hover:border-primary/40">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <PlatformBadge platform={capsule.sourcePlatform} />
              <Badge
                variant={capsule.status === 'completed' ? 'success' : 'secondary'}
                className="capitalize"
              >
                {capsule.status}
              </Badge>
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
              <CardTitle
                onClick={() => onSelect(capsule.id)}
                className="cursor-pointer truncate pt-0.5 text-sm font-semibold hover:text-primary"
              >
                {capsule.title}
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
                <DropdownMenuItem onClick={handleExportJson}>
                  <Download className="h-3.5 w-3.5" />
                  Export JSON
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportMarkdown}>
                  <FileText className="h-3.5 w-3.5" />
                  Export Markdown
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onDelete(capsule.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pb-4">
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
        <div className="mt-3 flex items-center gap-4 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <MessageSquare className="h-3 w-3" />
            {capsule.messageCount} messages
          </span>
          <span>Updated {formattedDate}</span>
        </div>
      </CardContent>

      <CardFooter className="justify-between bg-muted/30">
        <span className="truncate text-[11px] text-muted-foreground">
          {capsule.originalConversationTitle}
        </span>
        <Button
          size="sm"
          variant="default"
          className="h-7 shrink-0 text-xs"
          onClick={handleCopyContinuation}
          disabled={!capsule.continuationPrompt}
        >
          {copied ? (
            <>
              <Check className="h-3 w-3" />
              Copied Prompt
            </>
          ) : (
            <>
              Continue Conversation
              <ArrowRight className="h-3 w-3" />
            </>
          )}
        </Button>
      </CardFooter>
    </Card>
  );
}
