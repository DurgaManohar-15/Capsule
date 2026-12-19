import { SUPPORTED_PLATFORMS, type AIPlatform } from '@contextbridge/shared';
import { Badge } from '@/components/ui/badge';

interface PlatformBadgeProps {
  platform: AIPlatform;
}

export function PlatformBadge({ platform }: PlatformBadgeProps) {
  const info = SUPPORTED_PLATFORMS[platform];

  return (
    <Badge variant="outline" className="gap-1.5 font-normal">
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: info.accentColor }}
        aria-hidden="true"
      />
      {info.shortName}
    </Badge>
  );
}
