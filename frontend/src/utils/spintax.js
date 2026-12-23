const RANDOM_PREFIX_RE = /^\s*random\s*:\s*([\s\S]*)$/i;
const FIELD_NAME_RE = /^\s*(\w+)\s*$/;
const MISPLACED_RANDOM_RE = /^\s*random\b/i;
const MAX_DEPTH = 10;

function findClosingBraces(text, start) {
  let depth = 0;
  let i = start + 2;
  while (i < text.length) {
    if (text.startsWith('{{', i)) {
      depth += 1;
      i += 2;
    } else if (text.startsWith('}}', i)) {
      if (depth === 0) return i;
      depth -= 1;
      i += 2;
    } else {
      i += 1;
    }
  }
  return -1;
}

function splitRandomOptions(raw) {
  const options = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < raw.length; i += 1) {
    if (raw.startsWith('{{', i)) {
      depth += 1;
      current += '{{';
      i += 1;
      continue;
    }
    if (raw.startsWith('}}', i) && depth > 0) {
      depth -= 1;
      current += '}}';
      i += 1;
      continue;
    }
    if (raw[i] === '\\' && raw[i + 1] === '|') {
      current += '|';
      i += 1;
      continue;
    }
    if (raw[i] === '|' && depth === 0) {
      options.push(current.trim());
      current = '';
      continue;
    }
    current += raw[i];
  }
  options.push(current.trim());
  return options.filter(Boolean);
}

function addWarning(warnings, code, message, snippet) {
  const item = snippet ? { code, message, snippet: snippet.slice(0, 160) } : { code, message };
  if (!warnings.some((w) => w.code === item.code && w.message === item.message && w.snippet === item.snippet)) {
    warnings.push(item);
  }
}

function scanClassicSpintax(text, warnings) {
  let i = 0;
  while (i < text.length) {
    if (text.startsWith('{{', i)) {
      const end = findClosingBraces(text, i);
      i = end !== -1 ? end + 2 : i + 2;
      continue;
    }
    if (text[i] === '{') {
      const close = text.indexOf('}', i + 1);
      if (close !== -1 && text.slice(i + 1, close).includes('|') && !text.slice(i, close).includes('{{')) {
        const snippet = text.slice(i, close + 1);
        const inner = snippet.slice(1, -1).trim();
        if (inner && !inner.startsWith('{')) {
          addWarning(
            warnings,
            'classic_spintax',
            `Quickly spins {{random: option A | option B}}. ${snippet} is left unchanged.`,
            snippet,
          );
        }
        i = close + 1;
        continue;
      }
    }
    i += 1;
  }
}

function analyzeText(text, warnings, depth = 0) {
  if (!text || depth > MAX_DEPTH) return;
  let i = 0;
  while (i < text.length) {
    if (text.startsWith('{{', i)) {
      const end = findClosingBraces(text, i);
      if (end === -1) {
        addWarning(
          warnings,
          'unbalanced',
          'Unclosed {{ ... }} placeholder. It will be sent as literal text.',
          text.slice(i, i + 40),
        );
        i += 2;
        continue;
      }
      const inner = text.slice(i + 2, end);
      const raw = inner.trim();
      const snippet = `{{${inner}}}`;
      const randomMatch = raw.match(RANDOM_PREFIX_RE);
      if (randomMatch) {
        const options = splitRandomOptions(randomMatch[1]);
        if (!options.length) {
          addWarning(
            warnings,
            'empty_random',
            'This random placeholder has no options, so it will be sent unchanged. Use {{random: option A | option B}}.',
            snippet,
          );
        } else if (options.length === 1) {
          addWarning(
            warnings,
            'single_random_option',
            'This random placeholder has only one option, so every email will use the same wording.',
            snippet,
          );
        }
        options.forEach((option) => analyzeText(option, warnings, depth + 1));
      } else if (MISPLACED_RANDOM_RE.test(raw) && raw.includes('|')) {
        addWarning(
          warnings,
          'random_syntax',
          `Use {{random: option A | option B}}. ${snippet} is missing the colon after random, so it will be sent unchanged.`,
          snippet,
        );
      } else if (!FIELD_NAME_RE.test(raw)) {
        analyzeText(inner, warnings, depth + 1);
      }
      i = end + 2;
    } else {
      i += 1;
    }
  }
  scanClassicSpintax(text, warnings);
}

function topLevelRandoms(text) {
  const found = [];
  if (!text) return found;
  let i = 0;
  while (i < text.length) {
    if (text.startsWith('{{', i)) {
      const end = findClosingBraces(text, i);
      if (end === -1) {
        i += 2;
        continue;
      }
      const inner = text.slice(i + 2, end);
      const randomMatch = inner.trim().match(RANDOM_PREFIX_RE);
      if (randomMatch) {
        const options = splitRandomOptions(randomMatch[1]);
        if (options.length) found.push([options.join('\0'), options]);
      }
      i = end + 2;
    } else {
      i += 1;
    }
  }
  return found;
}

export function countTemplateVariations(...texts) {
  const nodes = new Map();
  texts.forEach((text) => {
    topLevelRandoms(text || '').forEach(([key, options]) => {
      if (!nodes.has(key)) nodes.set(key, options);
    });
  });
  let total = 1;
  let capped = false;
  for (const options of nodes.values()) {
    let nodeVars = 0;
    options.forEach((option) => {
      const sub = countTemplateVariations(option);
      nodeVars += sub.count;
      capped = capped || sub.capped;
    });
    total *= Math.max(nodeVars, 1);
    if (total > 10000) return { count: 10000, capped: true };
  }
  return { count: total, capped };
}

export function analyzeTemplates(...texts) {
  const warnings = [];
  texts.forEach((text) => analyzeText(text || '', warnings));
  const variations = countTemplateVariations(...texts);
  return {
    warnings,
    variation_count: variations.count,
    variation_count_capped: variations.capped,
  };
}
