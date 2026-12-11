export interface TextSpan { text: string; start: number; end: number; index: number }
// Offsets refer to the unchanged extracted text, in UTF-16 code units.
export function sentenceSpans(text: string): TextSpan[] {
  const spans: TextSpan[] = []; let cursor = 0;
  function emit(end: number) {
    const raw = text.slice(cursor, end); const start = cursor + raw.length - raw.trimStart().length;
    const value = raw.trim(); if (value) spans.push({text:value,start,end:start+value.length,index:spans.length}); cursor=end;
  }
  for (const match of text.matchAll(/[.!?]+["'’”\)\]]*(?=\s|$)/g)) {
    const end = match.index! + match[0].length;
    const before = text.slice(cursor, match.index! + 1); const next=text.slice(end).trimStart();
    if(match[0]==='.' && next && (/\b(?:Mr|Mrs|Ms|Dr|Prof|Rev|St|Jr|Sr)\.$/i.test(before) || /\b[A-Z]\.$/.test(before) && /^[A-Z]/.test(next) || /\b(?:e\.g|i\.e)\.$/i.test(before)))continue;
    emit(end);
  }
  emit(text.length);return spans;
}

export function textBlocks(text: string): TextSpan[] {
  const result: TextSpan[] = [];
  for (const match of text.matchAll(/[^\r\n]+(?:\r?\n(?!\r?\n)[^\r\n]+)*/g)) {
    result.push({text: match[0], start: match.index!, end: match.index! + match[0].length, index: result.length});
  }
  return result;
}
export function contextChunks(text: string, maximum = 8000, overlap = 500): TextSpan[] {
  if (maximum < 100 || overlap < 0 || overlap >= maximum) throw new Error('Invalid chunk size');
  const chunks: TextSpan[] = []; let start = 0;
  while (start < text.length) {
    let end = Math.min(start + maximum, text.length);
    if (end < text.length) { const cut = text.lastIndexOf('\n', end); if (cut > start + maximum / 2) end = cut + 1; }
    chunks.push({text:text.slice(start,end),start,end,index:chunks.length});
    if (end === text.length) break;
    start = end - overlap;
  }
  return chunks;
}
