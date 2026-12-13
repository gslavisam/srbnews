import {extractTopicStems} from '../shared/serbianStems';
import type {NewsArticle} from '../shared/types';

export interface ClusteredArticleItem {
  lead: NewsArticle;
  related: NewsArticle[];
}

const MAX_CLUSTER_GAP_MS = 18 * 60 * 60 * 1000;

export function clusterSimilarStories(articles: NewsArticle[]): ClusteredArticleItem[] {
  if (articles.length <= 1) {
    return articles.map((lead) => ({lead, related: []}));
  }

  const stemSets = articles.map((a) => new Set(extractTopicStems(a.title)));
  const stemIndex = new Map<string, number[]>();

  stemSets.forEach((stems, idx) => {
    stems.forEach((stem) => {
      const bucket = stemIndex.get(stem);
      if (bucket) {
        bucket.push(idx);
      } else {
        stemIndex.set(stem, [idx]);
      }
    });
  });

  const consumed = new Uint8Array(articles.length);
  const clusters: ClusteredArticleItem[] = [];

  for (let i = 0; i < articles.length; i++) {
    if (consumed[i]) continue;
    consumed[i] = 1;

    const lead = articles[i];
    const leadStems = stemSets[i];
    if (leadStems.size < 2) {
      clusters.push({lead, related: []});
      continue;
    }

    const candidateHits = new Map<number, number>();
    leadStems.forEach((stem) => {
      const matches = stemIndex.get(stem);
      if (!matches || matches.length > 40) return;
      for (const j of matches) {
        if (j <= i || consumed[j]) continue;
        candidateHits.set(j, (candidateHits.get(j) || 0) + 1);
      }
    });

    const related: NewsArticle[] = [];
    const seenSources = new Set<string>([lead.sourceId]);

    // Preserve display order for matched related stories
    const sortedCandidates = Array.from(candidateHits.entries())
      .filter(([, sharedCount]) => sharedCount >= 2)
      .sort((a, b) => a[0] - b[0]);

    for (const [j, sharedCount] of sortedCandidates) {
      const candidate = articles[j];
      if (seenSources.has(candidate.sourceId)) continue;
      if (Math.abs(lead.publishedTimestamp - candidate.publishedTimestamp) > MAX_CLUSTER_GAP_MS) {
        continue;
      }

      const candStems = stemSets[j];
      const unionSize = leadStems.size + candStems.size - sharedCount;
      const jaccard = unionSize > 0 ? sharedCount / unionSize : 0;

      if (sharedCount >= 3 || (sharedCount >= 2 && jaccard >= 0.4)) {
        consumed[j] = 1;
        seenSources.add(candidate.sourceId);
        related.push(candidate);
      }
    }

    clusters.push({lead, related});
  }

  return clusters;
}
