const SHAPES = {
  REST: { open: 0, width: 1, round: 0 },
  MBP:  { open: 0, width: 0.96, round: 0 },
  FV:   { open: 8, width: 1, round: 0 },
  TH:   { open: 9, width: 0.98, round: 0 },
  AA:   { open: 30, width: 1, round: 0.05 },
  EH:   { open: 20, width: 1.08, round: 0 },
  IH:   { open: 11, width: 1.16, round: 0 },
  OH:   { open: 22, width: 0.74, round: 0.85 },
  UW:   { open: 11, width: 0.56, round: 1 },
  SH:   { open: 11, width: 0.72, round: 0.7 },
  SZ:   { open: 7, width: 1.1, round: 0 },
  TDN:  { open: 12, width: 1, round: 0 },
  KG:   { open: 14, width: 0.96, round: 0 },
  NEUT: { open: 15, width: 0.96, round: 0.1 },
};

const EN_DIGRAPHS = {
  th: 'TH', sh: 'SH', ch: 'SH', ph: 'FV', ng: 'KG',
  ck: 'KG', oo: 'UW', ee: 'IH', ea: 'IH', ou: 'OH',
  oa: 'OH', ai: 'EH', ay: 'EH',
};

const EN_LETTERS = {
  a: 'AA', e: 'EH', i: 'IH', o: 'OH', u: 'UW', y: 'IH', w: 'UW',
  b: 'MBP', p: 'MBP', m: 'MBP', f: 'FV', v: 'FV',
  s: 'SZ', z: 'SZ', c: 'SZ', j: 'SH',
  t: 'TDN', d: 'TDN', n: 'TDN', l: 'TDN', r: 'TDN',
  k: 'KG', g: 'KG', q: 'KG', x: 'KG', h: 'KG',
};

const UR_LETTERS = {
  'ا': 'AA', 'آ': 'AA', 'ع': 'AA', 'ی': 'IH', 'ے': 'EH',
  'و': 'UW', 'ؤ': 'OH',
  'ب': 'MBP', 'پ': 'MBP', 'م': 'MBP',
  'ف': 'FV',
  'ث': 'SZ', 'س': 'SZ', 'ص': 'SZ', 'ز': 'SZ',
  'ذ': 'SZ', 'ض': 'SZ', 'ظ': 'SZ',
  'ش': 'SH', 'چ': 'SH', 'ج': 'SH', 'ژ': 'SH',
  'ت': 'TDN', 'ٹ': 'TDN', 'د': 'TDN', 'ڈ': 'TDN',
  'ن': 'TDN', 'ں': 'TDN', 'ل': 'TDN', 'ر': 'TDN',
  'ڑ': 'TDN', 'ط': 'TDN',
  'ک': 'KG', 'گ': 'KG', 'ق': 'KG', 'خ': 'KG',
  'غ': 'KG', 'ح': 'KG', 'ہ': 'KG', 'ھ': 'KG', 'ۃ': 'KG',
};

const VOWELS = new Set(['AA', 'EH', 'IH', 'OH', 'UW']);
const SOFT_PAUSES = new Set([',', ';', ':', '،', '؛']);
const HARD_PAUSES = new Set(['.', '!', '?', '۔', '؟', '…']);

export function cleanSpeechText(message) {
  return String(message || '')
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/([*_~])([^*_~]+)\1/g, '$2')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u20E3]/gu, '')
    .replace(/[\uFE0E\uFE0F\u200D]/g, '')
    .replace(/[*_~`|]/g, ' ')
    .replace(/\n+/g, '. ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function estimateClip(text, language, rate = 0.95) {
  const lower = String(text || '').toLowerCase();
  const speed = rate > 0 ? rate : 1;
  const visemes = [];
  const charTimes = new Array(lower.length + 1).fill(0);
  let clock = 0;

  function push(viseme, duration, phoneme) {
    const length = duration / speed;
    const last = visemes[visemes.length - 1];

    if (last && last.viseme === viseme) {
      last.end_ms = clock + length;
    } else {
      visemes.push({
        start_ms: clock,
        end_ms: clock + length,
        viseme,
        phoneme,
      });
    }

    clock += length;
  }

  for (let i = 0; i < lower.length; i += 1) {
    charTimes[i] = clock;
    const character = lower[i];
    const pair = lower.slice(i, i + 2);

    if (SOFT_PAUSES.has(character)) {
      push('REST', 200, character);
    } else if (HARD_PAUSES.has(character)) {
      push('REST', 360, character);
    } else if (/\s/.test(character)) {
      push('REST', 45, ' ');
    } else if (language !== 'Urdu' && EN_DIGRAPHS[pair]) {
      charTimes[i + 1] = clock;
      const shape = EN_DIGRAPHS[pair];
      push(shape, VOWELS.has(shape) ? 95 : 62, pair);
      i += 1;
    } else {
      const shape = language === 'Urdu'
        ? UR_LETTERS[character] || EN_LETTERS[character]
        : EN_LETTERS[character];

      if (shape) {
        push(shape, VOWELS.has(shape) ? 95 : 62, character);
      } else if (/[\p{L}\p{N}]/u.test(character)) {
        push('NEUT', 70, character);
      }
    }
  }

  charTimes[lower.length] = clock;

  return { visemes, charTimes, duration_ms: clock };
}


export function sampleClip(clip, milliseconds, offsetMs = 20) {
  const segments = clip.visemes;
  if (!segments.length) return SHAPES.REST;

  const time = Math.max(0, milliseconds + offsetMs);
  let index = segments.findIndex(
    (segment) => time >= segment.start_ms && time < segment.end_ms,
  );

  if (index < 0) return SHAPES.REST;

  const result = { open: 0, width: 0, round: 0 };
  let total = 0;

  for (
    let i = Math.max(0, index - 3);
    i <= Math.min(segments.length - 1, index + 3);
    i += 1
  ) {
    const segment = segments[i];
    const distance = time < segment.start_ms
      ? segment.start_ms - time
      : time >= segment.end_ms
        ? time - segment.end_ms
        : 0;

    const dominance = segment.viseme === 'MBP' ? 2.6
      : segment.viseme === 'FV' ? 1.8
        : segment.viseme === 'TH' ? 1.3 : 1;

    const weight = dominance * Math.exp(-(distance * distance) / (2 * 26 * 26));
    const shape = SHAPES[segment.viseme] || SHAPES.REST;

    result.open += shape.open * weight;
    result.width += shape.width * weight;
    result.round += shape.round * weight;
    total += weight;
  }

  return total
    ? {
        open: result.open / total,
        width: result.width / total,
        round: result.round / total,
      }
    : SHAPES.REST;
}

export function mouthPath(params, anchor, imageWidth, imageHeight, energy = 1) {
  if (!anchor || !imageWidth || !imageHeight) return '';

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const round = (value) => Math.round(value * 100) / 100;

  const halfWidth = Math.max(1, (anchor.width * imageWidth) / 2);
  const scale = halfWidth / 40;
  const loudness = 0.55 + 0.45 * clamp(energy, 0, 1);
  const opening = params.open * scale * loudness;
  const width = halfWidth * params.width * (1 - 0.4 * params.round);
  const centerX = anchor.x * imageWidth;
  const cornerY = anchor.y * imageHeight;
  const left = centerX - width;
  const right = centerX + width;

  const curve = halfWidth * 0.12 *
    (1 - 0.55 * Math.min(1, opening / (24 * scale)));
  const centerY = cornerY + curve;
  const upper = centerY - opening * 0.28;
  const lower = centerY + opening * 0.72;
  const reach = width * (0.62 + 0.38 * params.round);
  const upperControl = (4 * upper - cornerY) / 3;
  const lowerControl = (4 * lower - cornerY) / 3;

  return [
    `M${round(left)} ${round(cornerY)}`,
    `C${round(centerX - reach)} ${round(upperControl)}`,
    `${round(centerX + reach)} ${round(upperControl)}`,
    `${round(right)} ${round(cornerY)}`,
    `C${round(centerX + reach)} ${round(lowerControl)}`,
    `${round(centerX - reach)} ${round(lowerControl)}`,
    `${round(left)} ${round(cornerY)} Z`,
  ].join(' ');
}

export { SHAPES };
