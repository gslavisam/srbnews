export type SerbianScriptMode = 'original' | 'latin' | 'cyrillic';

const CYR_TO_LAT_DIGRAPHS: Record<string, [string, string]> = {
  Љ: ['LJ', 'Lj'],
  Њ: ['NJ', 'Nj'],
  Џ: ['DŽ', 'Dž'],
};

const CYR_TO_LAT_SINGLE: Record<string, string> = {
  А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Ђ: 'Đ', Е: 'E', Ж: 'Ž',
  З: 'Z', И: 'I', Ј: 'J', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O',
  П: 'P', Р: 'R', С: 'S', Т: 'T', Ћ: 'Ć', У: 'U', Ф: 'F', Х: 'H',
  Ц: 'C', Ч: 'Č', Ш: 'Š',
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž',
  з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n',
  њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u',
  ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š',
};

const LAT_TO_CYR_MAP: Record<string, string> = {
  A: 'А', B: 'Б', V: 'В', G: 'Г', D: 'Д', Đ: 'Ђ', E: 'Е', Ž: 'Ж',
  Z: 'З', I: 'И', J: 'Ј', K: 'К', L: 'Л', M: 'М', N: 'Н', O: 'О',
  P: 'П', R: 'Р', S: 'С', T: 'Т', Ć: 'Ћ', U: 'У', F: 'Ф', H: 'Х',
  C: 'Ц', Č: 'Ч', Š: 'Ш',
  a: 'а', b: 'б', v: 'в', g: 'г', d: 'д', đ: 'ђ', e: 'е', ž: 'ж',
  z: 'з', i: 'и', j: 'ј', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о',
  p: 'п', r: 'р', s: 'с', t: 'т', ć: 'ћ', u: 'у', f: 'ф', h: 'х',
  c: 'ц', č: 'ч', š: 'ш',
};

function isUpperCyrillic(ch: string | undefined): boolean {
  return Boolean(ch && /[А-ШЂЈЉЊЋЏ]/.test(ch));
}

export function toSerbianLatin(input: string): string {
  if (!input) return '';
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const digraph = CYR_TO_LAT_DIGRAPHS[ch];
    if (digraph) {
      const prev = input[i - 1];
      const next = input[i + 1];
      const allCapsContext = isUpperCyrillic(next) || (isUpperCyrillic(prev) && !/[а-шђјљњћџ]/.test(next || ''));
      out += allCapsContext ? digraph[0] : digraph[1];
      continue;
    }
    out += CYR_TO_LAT_SINGLE[ch] ?? ch;
  }
  return out;
}

function convertLatinWordToCyrillic(word: string): string {
  // Keep foreign words/acronyms containing q, w, x, y or already-URL tokens untouched
  if (/[qwxy]/i.test(word) || /^https?:\/\//i.test(word)) {
    return word;
  }

  let out = '';
  for (let i = 0; i < word.length; i++) {
    const pair = word.slice(i, i + 2);
    if (pair === 'LJ') {
      out += 'Љ';
      i++;
      continue;
    }
    if (pair === 'Lj') {
      out += 'Љ';
      i++;
      continue;
    }
    if (pair === 'lj') {
      out += 'љ';
      i++;
      continue;
    }
    if (pair === 'NJ') {
      out += 'Њ';
      i++;
      continue;
    }
    if (pair === 'Nj') {
      out += 'Њ';
      i++;
      continue;
    }
    if (pair === 'nj') {
      out += 'њ';
      i++;
      continue;
    }
    if (pair === 'DŽ' || pair === 'DZ') {
      if (pair === 'DŽ') {
        out += 'Џ';
        i++;
        continue;
      }
    }
    if (pair === 'Dž') {
      out += 'Џ';
      i++;
      continue;
    }
    if (pair === 'dž') {
      out += 'џ';
      i++;
      continue;
    }
    const ch = word[i];
    out += LAT_TO_CYR_MAP[ch] ?? ch;
  }
  return out;
}

export function toSerbianCyrillic(input: string): string {
  if (!input) return '';
  return input.replace(/https?:\/\/\S+|[A-Za-zČĆĐŠŽčćđšž]+/g, (token) =>
    convertLatinWordToCyrillic(token),
  );
}

export function convertSerbianScript(input: string, mode: SerbianScriptMode): string {
  if (!input || mode === 'original') return input;
  return mode === 'latin' ? toSerbianLatin(input) : toSerbianCyrillic(input);
}
