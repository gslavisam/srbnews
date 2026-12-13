import {toSerbianLatin} from './serbianScript.ts';

export const SERBIAN_STOP_STEMS = new Set([
  'srbija', 'srbiji', 'srbije', 'srbiju', 'srpski', 'srpska', 'srpske', 'srpsko',
  'beogra', 'novog', 'novih', 'danas', 'sutra', 'sinoc', 'posle', 'nakon',
  'tokom', 'prema', 'izmedj', 'protiv', 'zbog', 'kako', 'zasto', 'kolik',
  'ovako', 'ovaj', 'ovog', 'ovoj', 'ovih', 'koji', 'koja', 'koje', 'kojih',
  'kojim', 'kojoj', 'svoje', 'svoju', 'svojim', 'svojih', 'njegov', 'njena',
  'njenog', 'jedan', 'jedna', 'jedno', 'jednog', 'vise', 'manje', 'velik',
  'velika', 'veliki', 'veliko', 'malo', 'nesto', 'nista', 'svako', 'svima',
  'mozda', 'treba', 'moze', 'mogu', 'imaju', 'nemaju', 'postao', 'postaj',
  'rekao', 'rekla', 'izjavi', 'poruci', 'otkrio', 'otkril', 'saopst', 'najnov',
  'uzivo', 'video', 'foto', 'vesti', 'vest', 'godin', 'mesec', 'nedelj',
  'dana', 'sati', 'ljudi', 'svetu', 'sveta', 'drzav', 'pitanj', 'odgovo',
  'slucaj', 'razlog', 'nacin', 'prvi', 'prva', 'prvo', 'drugi', 'druga',
  'drugo', 'svih', 'samo', 'tako', 'onda', 'kada', 'svega', 'svemu',
  'toga', 'tome', 'bilo', 'bila', 'bili', 'bude', 'budu', 'jeste',
  'nije', 'nisu', 'hoce', 'nece', 'pred', 'kroz', 'pored', 'ispod',
  'iznad', 'mora', 'moraju', 'dobio', 'dobila', 'ceka', 'cekaju', 'trazi',
  'traze', 'ponovo', 'upravo', 'uprkos', 'kakav', 'kakva', 'kakvo',
]);

export function normalizeSerbianStem(word: string): string {
  const ascii = toSerbianLatin(word)
    .toLowerCase()
    .replace(/đ/g, 'dj')
    .replace(/ž/g, 'z')
    .replace(/č|ć/g, 'c')
    .replace(/š/g, 's');
  return ascii.length >= 7 ? ascii.slice(0, 6) : ascii;
}

export function extractTopicStems(title: string): string[] {
  const rawWords = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);

  const unique = new Set<string>();
  for (const w of rawWords) {
    const stem = normalizeSerbianStem(w);
    if (stem.length >= 4 && !SERBIAN_STOP_STEMS.has(stem)) {
      unique.add(stem);
    }
  }
  return Array.from(unique);
}
