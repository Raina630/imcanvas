const issueTypes = {
  invalid_structure: '文本不通顺',
  theme_not_covered: '内容有误',
  missing_theme: '内容有误',
  selling_point_not_covered: '不符合品牌卖点',
};

// Locations use UTF-16 offsets into the exact, untrimmed script, like textarea selections.
// Providers can return multiple ranges or an exact quote (all occurrences are marked).
export function scriptReviewSegments(body, issues = []) {
  const located = [], unlocated = [];
  issues.forEach((source, index) => {
    const issue = typeof source === 'string' ? { message: source } : source || {};
    const detail = { id: index, type: issue.type || issue.category || issueTypes[issue.code] || '内容有误',
      message: issue.message || issue.reason || '请核对这处文本。' };
    let ranges = Array.isArray(issue.ranges) ? issue.ranges : issue.range ? [issue.range] : [];
    if (!ranges.length && Number.isInteger(issue.start)) ranges = [issue];
    const quote = typeof issue.quote === 'string' ? issue.quote : typeof issue.text === 'string' ? issue.text : '';
    if (!ranges.length && quote) {
      ranges = [];
      for (let start = body.indexOf(quote); start !== -1; start = body.indexOf(quote, start + quote.length)) {
        ranges.push({ start, end: start + quote.length });
      }
    }
    const valid = ranges.filter(range => range && Number.isInteger(range.start) && Number.isInteger(range.end) &&
      range.start >= 0 && range.end > range.start && range.end <= body.length);
    if (!valid.length) unlocated.push(detail);
    valid.forEach(range => located.push({ ...range, detail }));
  });
  const boundaries = [...new Set([0, body.length, ...located.flatMap(range => [range.start, range.end])])].sort((a, b) => a - b);
  const segments = boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1];
    const details = [...new Map(located.filter(range => range.start < end && range.end > start)
      .map(range => [range.detail.id, range.detail])).values()];
    return { start, end, text: body.slice(start, end), issues: details };
  });
  return { segments, unlocated, hasAnnotations: located.length > 0 };
}
