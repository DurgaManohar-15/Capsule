import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileText,
  RefreshCw,
  Save,
} from 'lucide-react';
import {
  buildContinuationPrompt,
  exportCapsuleToMarkdown,
  type CapsuleStatus,
  type ContextCapsule,
  type ContextSummary,
} from '@contextbridge/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PlatformBadge } from '@/components/capsules/PlatformBadge';
import { cn } from '@/lib/utils';

interface CapsuleDetailViewProps {
  capsule: ContextCapsule;
  onBack: () => void;
  onSave: (updated: ContextCapsule) => Promise<void>;
}

function linesToArray(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function arrayToLines(items: string[]): string {
  return items.join('\n');
}

export function CapsuleDetailView({
  capsule,
  onBack,
  onSave,
}: CapsuleDetailViewProps) {
  const [activeTab, setActiveTab] = useState<'summary' | 'transcript'>('summary');
  const [title, setTitle] = useState(capsule.title);
  const [status, setStatus] = useState<CapsuleStatus>(capsule.status);
  const [summary, setSummary] = useState<ContextSummary>(capsule.summary);
  const [continuationPrompt, setContinuationPrompt] = useState(
    capsule.continuationPrompt,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleRegeneratePrompt = () => {
    const regenerated = buildContinuationPrompt({
      title: title.trim() || capsule.title,
      sourcePlatform: capsule.sourcePlatform,
      summary,
      messages: capsule.messages,
    });
    setContinuationPrompt(regenerated);
  };

  const handleSaveChanges = async () => {
    setIsSaving(true);
    try {
      const updated: ContextCapsule = {
        ...capsule,
        title: title.trim() || capsule.title,
        status,
        summary,
        continuationPrompt,
        updatedAt: new Date().toISOString(),
      };
      await onSave(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(capsule, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || capsule.title).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportMarkdown = () => {
    const md = exportCapsuleToMarkdown({
      ...capsule,
      title: title.trim() || capsule.title,
      status,
      summary,
      continuationPrompt,
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || capsule.title).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyPrompt = async () => {
    await navigator.clipboard.writeText(continuationPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Button>
          <PlatformBadge platform={capsule.sourcePlatform} />
          <Badge variant="secondary">{capsule.messageCount} messages</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportMarkdown}>
            <FileText className="h-3.5 w-3.5" />
            Export Markdown
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportJson}>
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </Button>
          <Button variant="outline" size="sm" onClick={handleCopyPrompt}>
            {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Prompt'}
          </Button>
          <Button size="sm" onClick={handleSaveChanges} disabled={isSaving}>
            {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {savedNotice ? 'Saved' : isSaving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Capsule Title
            </label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Progress Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as CapsuleStatus)}
              className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center gap-2 border-b border-border pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('summary')}
          className={cn(
            'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
            activeTab === 'summary'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          Context Summary & Continuation
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('transcript')}
          className={cn(
            'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
            activeTab === 'transcript'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          Original Transcript ({capsule.messages.length})
        </button>
      </div>

      {activeTab === 'summary' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Structured Context Summary (12 Sections)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <FieldTextarea
                label="1. Original Objective"
                value={summary.originalObjective}
                onChange={(v) => setSummary({ ...summary, originalObjective: v })}
              />
              <FieldTextarea
                label="2. Project Background"
                value={summary.projectBackground}
                onChange={(v) => setSummary({ ...summary, projectBackground: v })}
              />
              <FieldTextarea
                label="3. Important Requirements (one per line)"
                value={arrayToLines(summary.importantRequirements)}
                onChange={(v) =>
                  setSummary({ ...summary, importantRequirements: linesToArray(v) })
                }
              />
              <FieldTextarea
                label="4. Technical Stack (one per line)"
                value={arrayToLines(summary.technicalStack)}
                onChange={(v) =>
                  setSummary({ ...summary, technicalStack: linesToArray(v) })
                }
              />
              <FieldTextarea
                label="5. Completed Work (one per line)"
                value={arrayToLines(summary.completedWork)}
                onChange={(v) =>
                  setSummary({ ...summary, completedWork: linesToArray(v) })
                }
              />
              <FieldTextarea
                label="6. Important Decisions (one per line)"
                value={arrayToLines(summary.importantDecisions)}
                onChange={(v) =>
                  setSummary({ ...summary, importantDecisions: linesToArray(v) })
                }
              />
              <FieldTextarea
                label="7. Current Progress"
                value={summary.currentProgress}
                onChange={(v) => setSummary({ ...summary, currentProgress: v })}
              />
              <FieldTextarea
                label="8. Pending Tasks (one per line)"
                value={arrayToLines(summary.pendingTasks)}
                onChange={(v) =>
                  setSummary({ ...summary, pendingTasks: linesToArray(v) })
                }
              />
              <FieldTextarea
                label="9. Errors and Problems (one per line)"
                value={arrayToLines(summary.errorsAndProblems)}
                onChange={(v) =>
                  setSummary({ ...summary, errorsAndProblems: linesToArray(v) })
                }
              />
              <FieldTextarea
                label="11. User Preferences (one per line)"
                value={arrayToLines(summary.userPreferences)}
                onChange={(v) =>
                  setSummary({ ...summary, userPreferences: linesToArray(v) })
                }
              />
              <FieldTextarea
                label="12. Next Action"
                value={summary.nextAction}
                onChange={(v) => setSummary({ ...summary, nextAction: v })}
              />
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <CardTitle>Continuation Prompt</CardTitle>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={handleRegeneratePrompt}
                >
                  <RefreshCw className="h-3 w-3" />
                  Regenerate
                </Button>
              </CardHeader>
              <CardContent>
                <textarea
                  value={continuationPrompt}
                  onChange={(e) => setContinuationPrompt(e.target.value)}
                  rows={18}
                  className="w-full rounded-md border border-input bg-background p-3 font-mono text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>
                  10. Important Code ({summary.importantCode.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {summary.importantCode.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No code snippets captured in this conversation.
                  </p>
                ) : (
                  summary.importantCode.map((snippet, idx) => (
                    <div
                      key={`${snippet.language}-${idx}`}
                      className="rounded-md border border-border bg-background p-3"
                    >
                      <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="font-medium uppercase">{snippet.language}</span>
                        {snippet.explanation && <span>{snippet.explanation}</span>}
                      </div>
                      <pre className="max-h-40 overflow-auto text-[11px] leading-relaxed text-foreground">
                        <code>{snippet.code}</code>
                      </pre>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Preserved Original Transcript</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {capsule.messages.map((msg) => (
              <div
                key={msg.id}
                className="rounded-md border border-border bg-background p-3.5"
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <Badge
                    variant={msg.role === 'user' ? 'default' : 'secondary'}
                    className="uppercase"
                  >
                    #{msg.sequenceNumber} · {msg.role}
                  </Badge>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-foreground">
                  {msg.content}
                </pre>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function FieldTextarea({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  );
}
