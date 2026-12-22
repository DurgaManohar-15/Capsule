import { AlertTriangle } from 'lucide-react';
import type {
  CaptureIntegrityReport,
  ContextQualityReport,
  ConversationTopic,
  QualityLevel,
} from '@contextbridge/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const LEVELS: Record<QualityLevel, { label: string; variant: 'success' | 'secondary' | 'outline' }> = {
  good: { label: 'Good', variant: 'success' },
  partial: { label: 'Partial', variant: 'secondary' },
  missing: { label: 'Not found', variant: 'outline' },
};

const CAPTURE_LABELS: Record<CaptureIntegrityReport['status'], string> = {
  complete: 'Complete: the whole chat was read',
  incomplete: 'Incomplete: part of the chat is missing',
  unverified: 'Not verified: the site gives no way to confirm it',
};

interface QualityReportProps {
  report: ContextQualityReport;
  capture?: CaptureIntegrityReport;
  topics?: ConversationTopic[];
}

export function QualityReport({ report, capture, topics }: QualityReportProps) {
  const facts: [string, string | number][] = capture
    ? [
        ['Status', CAPTURE_LABELS[capture.status]],
        ['Messages', capture.totalMessages],
        ['From you', capture.userMessages],
        ['From the AI', capture.assistantMessages],
        ['Images or media kept as placeholders', capture.unsupportedContentCount],
        ['Captured', capture.capturedAt ? new Date(capture.capturedAt).toLocaleString() : 'Unknown'],
        ['Last message', capture.lastMessagePreview || 'None'],
      ]
    : [];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {report.warnings.length > 0 && (
        <div className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs lg:col-span-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <ul className="space-y-1">
            {report.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle>What was extracted</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border text-xs">
            {report.dimensions.map((dimension) => (
              <li key={dimension.id} className="flex items-center justify-between gap-3 py-2">
                <span>
                  <span className="font-medium text-foreground">{dimension.label}</span>
                  <span className="block text-muted-foreground">{dimension.detail}</span>
                </span>
                <Badge variant={LEVELS[dimension.level].variant}>
                  {LEVELS[dimension.level].label}
                </Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Capture report</CardTitle>
          </CardHeader>
          <CardContent className="text-xs">
            {capture ? (
              <dl className="space-y-2">
                {facts.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="shrink-0 text-muted-foreground">{label}</dt>
                    <dd className="min-w-0 break-words text-right text-foreground">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-muted-foreground">
                This capsule was saved before capture reports existed. Save the chat again to get one.
              </p>
            )}
          </CardContent>
        </Card>

        {topics && topics.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Topics in this chat</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-xs">
                {topics.map((topic) => (
                  <li key={`${topic.startMessage}-${topic.label}`} className="flex justify-between gap-3">
                    <span className="min-w-0 break-words">
                      {topic.label}
                      <span className="block text-muted-foreground">
                        Messages #{topic.startMessage} to #{topic.endMessage}
                      </span>
                    </span>
                    <Badge variant={topic.status === 'active' ? 'default' : 'secondary'} className="h-fit capitalize">
                      {topic.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
