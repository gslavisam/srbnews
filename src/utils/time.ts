export function formatSerbianRelativeTime(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return '';
  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMinutes = Math.floor(diffMs / 60000);

  if (diffMinutes < 1) return 'upravo';
  if (diffMinutes < 60) return `pre ${diffMinutes}min`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `pre ${diffHours}h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'juče';
  if (diffDays < 7) return `pre ${diffDays}d`;

  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString('sr-Latn-RS', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return `${d.getDate()}.${d.getMonth() + 1}.`;
  }
}

export function formatExactDateTime(isoOrTimestamp: string | number): string {
  const d = new Date(isoOrTimestamp);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleString('sr-Latn-RS', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return d.toLocaleString();
  }
}
