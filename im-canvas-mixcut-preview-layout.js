const unitsOf = text => Array.from(text).reduce((total, char) => total + (/[^\x00-\xff]/u.test(char) ? 1 : .55), 0);

/** Scale the whole title hierarchy to its frame region, preserving every line. */
export function mixcutPreviewTitleSizes(titles = []) {
  const sizes = [7.2, 4.5, 3.9];
  const height = () => titles.slice(0, 3).reduce((total, title, index) => {
    if (!title?.trim()) return total;
    const size = sizes[index];
    const lines = title.split('\n').reduce((count, line) => count + Math.max(1, Math.ceil(unitsOf(line) * size / 86)), 0);
    return total + lines * size * (index === 0 ? 1.18 : 1.28) + (index === 1 ? size * .5 : 0) + 1.2;
  }, 0);
  for (let attempt = 0; attempt < 100 && height() > 44; attempt++) sizes.forEach((size, index) => { sizes[index] = size * .97; });
  return sizes.map(size => Math.round(size * 100) / 100);
}

export const mixcutPreviewTitles = (titles = []) => titles.slice(0, 3).map((title, index) =>
  index === 0 ? String(title || '').replace(/([，；])\s*/gu, '$1\n') : title);

function captionLines(clause) {
  const chars = Array.from(clause), lines = [];
  let remaining = chars;
  while (unitsOf(remaining.join('')) > 16) {
    const total = unitsOf(remaining.join(''));
    const target = total / Math.ceil(total / 16);
    let units = 0, best = 1, score = Infinity;
    for (let index = 0; index < remaining.length - 1; index++) {
      units += unitsOf(remaining[index]);
      if (units > 16) break;
      const next = Math.abs(units - target) - (/[、，；：]/u.test(remaining[index]) ? 1.5 : 0);
      if (next < score) { score = next; best = index + 1; }
    }
    lines.push(remaining.slice(0, best).join('').trim());
    remaining = remaining.slice(best);
  }
  if (remaining.join('').trim()) lines.push(remaining.join('').trim());
  return lines;
}

/** Break at sentence boundaries, keeping short captions together for playback. */
export function mixcutPreviewCaptions(text = '') {
  const source = String(text).trim();
  const clauses = source.split(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})|\n+/u).flatMap(paragraph =>
    paragraph.match(/[^，。！？；：]+[，。！？；：]*/gu) || (paragraph ? [paragraph] : []));
  const pages = [];
  let pending = [];
  const flush = () => { if (pending.length) pages.push(pending.join('\n')); pending = []; };
  for (const clause of clauses) {
    const lines = captionLines(clause);
    if (lines.length > 1) {
      flush();
      for (let index = 0; index < lines.length; index += 2) pages.push(lines.slice(index, index + 2).join('\n'));
    } else {
      pending.push(...lines);
      if (pending.length === 2) flush();
    }
  }
  flush();
  const total = pages.reduce((sum, page) => sum + unitsOf(page), 0);
  let position = 0;
  return pages.map(text => {
    const start = total ? position / total : 0;
    position += unitsOf(text);
    return { text, start, end:total ? position / total : 1 };
  });
}

export function mixcutPreviewCaptionAt(captions, time, duration) {
  const progress = duration > 0 ? Math.max(0, Math.min(.999999, time / duration)) : 0;
  return Math.max(0, captions.findIndex(caption => progress < caption.end));
}
