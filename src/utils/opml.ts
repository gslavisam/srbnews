import {SOURCES_CATALOG, SOURCE_GROUPS} from '../shared/sources';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildCatalogOpml(): string {
  const nowRfc = new Date().toUTCString();
  const groupOutlines = SOURCE_GROUPS.map((group) => {
    const sources = SOURCES_CATALOG.filter((s) => s.group === group);
    if (sources.length === 0) return '';

    const itemsXml = sources
      .map((source) => {
        const primaryFeed = source.feeds[0];
        if (!primaryFeed) return '';
        const name = escapeXml(source.name);
        const xmlUrl = escapeXml(primaryFeed.url);
        const htmlUrl = escapeXml(source.websiteUrl);
        return `      <outline type="rss" text="${name}" title="${name}" xmlUrl="${xmlUrl}" htmlUrl="${htmlUrl}" />`;
      })
      .filter(Boolean)
      .join('\n');

    const groupTitle = escapeXml(group);
    return `    <outline text="${groupTitle}" title="${groupTitle}">\n${itemsXml}\n    </outline>`;
  })
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>Serbian News — RSS izvori</title>
    <dateCreated>${escapeXml(nowRfc)}</dateCreated>
  </head>
  <body>
${groupOutlines}
  </body>
</opml>
`;
}

export function parseOpmlMatchingSourceIds(opmlXml: string): {
  matchedIds: string[];
  totalOutlines: number;
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(opmlXml, 'text/xml');
  const outlines = Array.from(doc.querySelectorAll('outline[xmlUrl], outline[xmlurl]'));

  const matchedSet = new Set<string>();

  for (const outline of outlines) {
    const xmlUrl = (outline.getAttribute('xmlUrl') || outline.getAttribute('xmlurl') || '')
      .trim()
      .toLowerCase();
    const htmlUrl = (outline.getAttribute('htmlUrl') || outline.getAttribute('htmlurl') || '')
      .trim()
      .toLowerCase();

    if (!xmlUrl && !htmlUrl) continue;

    let hostname = '';
    try {
      hostname = new URL(xmlUrl || htmlUrl).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      hostname = '';
    }

    for (const source of SOURCES_CATALOG) {
      const exactFeedMatch = source.feeds.some((f) => f.url.toLowerCase() === xmlUrl);
      const domainMatch =
        hostname !== '' &&
        hostname !== 'news.google.com' &&
        source.allowedDomains.some(
          (d) =>
            d.toLowerCase().replace(/^www\./, '') === hostname ||
            hostname.endsWith(`.${d.toLowerCase().replace(/^www\./, '')}`),
        );

      if (exactFeedMatch || domainMatch) {
        matchedSet.add(source.id);
      }
    }
  }

  return {
    matchedIds: Array.from(matchedSet),
    totalOutlines: outlines.length,
  };
}
