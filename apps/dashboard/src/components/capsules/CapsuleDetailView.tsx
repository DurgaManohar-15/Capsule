import { useId, useMemo, useState } from 'react';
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
  assessContextQuality,
  buildContinuationPrompt,
  type CapsuleStatus,
  type ContextCapsule,
  type ContextSummary,
} from '@contextbridge/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PlatformBadge } from '@/components/capsules/PlatformBadge';
import { QualityReport } from '@/components/capsules/QualityReport';
import { downloadJson, downloadMarkdown } from '@/lib/download';
import { cn } from '@/lib/utils';

interface CapsuleDetailViewProps {
  capsule: ContextCapsule;
  onBack: () => void;
  onSave: (updated: ContextCapsule) => Promise<void>;
  onUsed: (id: string) => void;
}

function linesToArray(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function CapsuleDetailView({
  capsule,
  onBack,
  onSave,
  onUsed,
}: CapsuleDetailViewProps) {
  const [activeTab, setActiveTab] = useState<'summary' | 'transcript' | 'quality'>('summary');
  const [title, setTitle] = useState(capsule.title);
  const [status, setStatus] = useState<CapsuleStatus>(capsule.status);
  const [summary, setSummary] = useState<ContextSummary>(capsule.summary);
  const [continuationPrompt, setContinuationPrompt] = useState(
    capsule.continuationPrompt,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copied, setCopied] = useState(false);

  const [saveError, setSaveError] = useState('');

  /** The capsule as it currently looks on screen, including unsaved edits. */
  const current = useMemo<ContextCapsule>(
    () => ({
      ...capsule,
      title: title.trim() || capsule.title,
      status,
      summary,
      continuationPrompt,
    }),
    [capsule, title, status, summary, continuationPrompt],
  );
  const quality = useMemo(() => assessContextQuality(current), [current]);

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
    setSaveError('');
    try {
      await onSave({ ...current, updatedAt: new Date().toISOString() });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch {
      setSaveError('Your changes could not be saved in this browser. Copy them before leaving.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyPrompt = async () => {
    await navigator.clipboard.writeText(continuationPrompt);
    setCopied(true);
    onUsed(capsule.id);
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
          <Button variant="outline" size="sm" onClick={() => downloadMarkdown(current)}>
            <FileText className="h-3.5 w-3.5" />
            Export Markdown
          </Button>
          <Button variant="outline" size="sm" onClick={() => downloadJson(current)}>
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

      {saveError && (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive">
          {saveError}
        </p>
      )}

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
        <button
          type="button"
          onClick={() => setActiveTab('quality')}
          className={cn(
            'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
            activeTab === 'quality'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          Quality & Capture
          {quality.warnings.length > 0 && ` (${quality.warnings.length})`}
        </button>
      </div>

      {activeTab === 'quality' ? (
        <QualityReport report={quality} capture={capsule.capture} topics={summary.topics} />
      ) : activeTab === 'summary' ? (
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
              <ListField
                label="3. Important Requirements (one per line)"
                items={summary.importantRequirements}
                onChange={(items) => setSummary({ ...summary, importantRequirements: items })}
              />
              <ListField
                label="4. Technical Stack (one per line)"
                items={summary.technicalStack}
                onChange={(items) => setSummary({ ...summary, technicalStack: items })}
              />
              <ListField
                label="5. Completed Work (one per line)"
                items={summary.completedWork}
                onChange={(items) => setSummary({ ...summary, completedWork: items })}
              />
              <ListField
                label="6. Important Decisions (one per line)"
                items={summary.importantDecisions}
                onChange={(items) => setSummary({ ...summary, importantDecisions: items })}
              />
              <FieldTextarea
                label="7. Current Progress"
                value={summary.currentProgress}
                onChange={(v) => setSummary({ ...summary, currentProgress: v })}
              />
              <ListField
                label="8. Pending Tasks (one per line)"
                items={summary.pendingTasks}
                onChange={(items) => setSummary({ ...summary, pendingTasks: items })}
              />
              <ListField
                label="9. Errors and Problems (one per line)"
                items={summary.errorsAndProblems}
                onChange={(items) => setSummary({ ...summary, errorsAndProblems: items })}
              />
              <ListField
                label="11. User Preferences (one per line)"
                items={summary.userPreferences}
                onChange={(items) => setSummary({ ...summary, userPreferences: items })}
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
                <CardTitle>
                  Continuation Prompt
                  <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                    about {quality.promptTokens.toLocaleString()} tokens
                  </span>
                </CardTitle>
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
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={Math.min(8, Math.max(2, value.split('\n').length))}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  );
}

/**
 * Edits a list as one item per line. The text being typed is kept as it is; cleaning it on
 * every keystroke would swallow spaces and new lines.
 */
function ListField({
  label,
  items,
  onChange,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
}) {
  const [draft, setDraft] = useState(() => items.join('\n'));
  return (
    <FieldTextarea
      label={label}
      value={draft}
      onChange={(value) => {
        setDraft(value);
        onChange(linesToArray(value));
      }}
    />
  );
}
