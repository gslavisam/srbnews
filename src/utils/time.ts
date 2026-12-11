export function formatSerbianRelativeTime(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMinutes = Math.floor(diffMs / 60000);

  if (diffMinutes < 1) return 'upravo';
  if (diffMinutes < 60) return `pre ${diffMinutes}min`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `pre ${diffHours}h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'juče';
  if (diffDays < 7) return `pre ${diffDays}d`;

  return new Date(timestamp).toLocaleDateString('sr-Latn-RS', {
    day: 'numeric',
    month: 'short',
  });
}

export function formatExactDateTime(isoOrTimestamp: string | number): string {
  const d = new Date(isoOrTimestamp);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('sr-Latn-RS', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
