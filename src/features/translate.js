/**
 * Korean translation for foreign lyric lines (ported from Aria).
 * Only the lyric text is sent (Google Translate's free endpoint, MyMemory as a fallback),
 * never any account information.
 */

const GOOGLE = 'https://translate.googleapis.com/translate_a/single';
const cache = new Map();

function isMostlyKorean(text) {
  const letters = String(text).match(/\p{L}/gu) ?? [];
  if (!letters.length) return true;
  const hangul = letters.filter((c) => /[가-힣ㄱ-ㆎ]/.test(c)).length;
  return hangul / letters.length > 0.5;
}

/** Indexes of lines that have letters and are not mostly Korean. */
export function foreignLines(lines) {
  return lines
    .map((text, i) => (/\p{L}/u.test(text ?? '') && !isMostlyKorean(text) ? i : -1))
    .filter((i) => i >= 0);
}

function guessLanguage(text) {
  if (/[぀-ヿ]/.test(text)) return 'ja';
  if (/[一-鿿]/.test(text)) return 'zh-CN';
  if (/[Ѐ-ӿ]/.test(text)) return 'ru';
  if (/[ñ¿¡]/i.test(text)) return 'es';
  return 'en';
}

/** Groups lines so each request stays short (and a bad response only affects a few lines). */
function chunkLines(lines, maxLines = 20, maxChars = 900) {
  const chunks = [];
  let current = [];
  let size = 0;
  for (const line of lines) {
    if (current.length && (current.length >= maxLines || size + line.length + 1 > maxChars)) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(line);
    size += line.length + 1;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/** Run `fn` over `items` with at most `limit` running at once; results keep their order. */
async function pool(items, limit, fn) {
  const out = Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Google's [[["번역\n","원문\n",…],…]] back into lines; null when the line count differs. */
function parseTranslation(data, expected) {
  if (!Array.isArray(data?.[0])) return null;
  const text = data[0].map((part) => (Array.isArray(part) ? (part[0] ?? '') : '')).join('');
  const lines = text.split('\n').map((l) => l.trim());
  if (lines.length === expected + 1 && lines[expected] === '') lines.pop();
  return lines.length === expected ? lines : null;
}

async function google(q) {
  const r = await fetch(
    `${GOOGLE}?${new URLSearchParams({ client: 'gtx', sl: 'auto', tl: 'ko', dt: 't', q })}`,
    { signal: AbortSignal.timeout(8000) },
  );
  if (!r.ok) throw Error('번역 오류 ' + r.status);
  return r.json();
}

async function googleTranslate(lines) {
  const chunks = await pool(chunkLines(lines), 4, async (chunk) => {
    const whole = parseTranslation(await google(chunk.join('\n')), chunk.length);
    if (whole) return whole;
    // Line count came back different: translate this chunk line by line.
    return pool(chunk, 6, async (line) => parseTranslation(await google(line), 1)?.[0] ?? '');
  });
  return chunks.flat();
}

async function myMemoryTranslate(lines) {
  return pool(lines, 4, async (line) => {
    try {
      const params = new URLSearchParams({ q: line, langpair: `${guessLanguage(line)}|ko` });
      const r = await fetch(`https://api.mymemory.translated.net/get?${params}`, {
        signal: AbortSignal.timeout(8000),
      });
      const data = r.ok ? await r.json() : null;
      return data?.responseStatus === 200 ? data.responseData.translatedText : '';
    } catch {
      return '';
    }
  });
}

/**
 * Translations for every line (empty string = no translation), cached per `key`.
 * Returns null when nothing needs translating.
 */
export async function translateLyrics(key, lines) {
  if (cache.has(key)) return cache.get(key);
  const indexes = foreignLines(lines);
  if (!indexes.length) return null;
  // Choruses repeat: translate each distinct line once.
  const unique = [...new Set(indexes.map((i) => lines[i]))];
  let translated;
  try {
    translated = await googleTranslate(unique);
  } catch {
    translated = await myMemoryTranslate(unique);
  }
  const byText = new Map(unique.map((text, i) => [text, translated[i] ?? '']));
  const result = Array(lines.length).fill('');
  indexes.forEach((lineIndex) => {
    const t = byText.get(lines[lineIndex]) ?? '';
    // Skip translations equal to the original (names, "oh oh", …).
    if (t && t.trim().toLowerCase() !== lines[lineIndex].trim().toLowerCase())
      result[lineIndex] = t;
  });
  if (!result.some(Boolean)) return null;
  cache.set(key, result);
  return result;
}
