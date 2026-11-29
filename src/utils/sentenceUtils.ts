export function cleanText(text?: string): string {
  if (!text) return '';
  return text
    .replace(/[\(（][^）\)]*[\)）]/g, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/(~~)(.*?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/\[([^\]]+)\]\(.*?\)/g, '$1')
    .replace(/\[[KWkw]?\d+\]/g, '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function splitSentences(rawText?: string, maxLen = 40): string[] {
  const text = cleanText(rawText);
  if (!text) return [];

  const mainPunctRegex = /[^。？！；\n?!;…]+(?:(?:[。？！；\n?!;…]|\.(?!\d))+[”"’'）\)]*|$)/g;
  const rawMatches = text.match(mainPunctRegex) || [text];
  const result: string[] = [];

  for (const rawPart of rawMatches) {
    const part = rawPart.trim();
    if (!part) continue;

    if (part.length <= maxLen) {
      result.push(part);
    } else {
      const subRegex = /[^，,、]+(?:[，,、]+[”"’'）\)]*|$)/g;
      const subMatches = part.match(subRegex) || [part];
      let current = '';

      for (const rawSub of subMatches) {
        const sub = rawSub.trim();
        if (!sub) continue;
        if (!current) {
          current = sub;
        } else if ((current + sub).length <= maxLen) {
          current += sub;
        } else {
          result.push(current);
          current = sub;
        }
      }
      if (current) {
        if (current.length > maxLen) {
          for (let i = 0; i < current.length; i += maxLen) {
            result.push(current.slice(i, i + maxLen));
          }
        } else {
          result.push(current);
        }
      }
    }
  }

  return result.filter((s) => s.length > 0);
}

