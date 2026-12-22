import { exportCapsuleToMarkdown, type ContextCapsule } from '@contextbridge/shared';

/** File name from a title in any script. */
export function fileNameFor(title: string, extension: string): string {
  const base = title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  return `${base.slice(0, 80) || 'capsule'}.${extension}`;
}

function download(text: string, type: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function downloadJson(capsule: ContextCapsule): void {
  download(JSON.stringify(capsule, null, 2), 'application/json', fileNameFor(capsule.title, 'json'));
}

export function downloadMarkdown(capsule: ContextCapsule): void {
  download(
    exportCapsuleToMarkdown(capsule),
    'text/markdown;charset=utf-8',
    fileNameFor(capsule.title, 'md'),
  );
}
