import { SUPPORTED_PLATFORMS, type AIPlatform } from '@contextbridge/shared';

interface PlatformBadgeProps {
  platform: AIPlatform;
}

export function PlatformBadge({ platform }: PlatformBadgeProps) {
  const info = SUPPORTED_PLATFORMS[platform];

  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: info.accentColor }}
        aria-hidden="true"
      />
      {info.shortName}
    </span>
  );
}
