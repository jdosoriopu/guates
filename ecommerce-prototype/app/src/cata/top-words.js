// Array.prototype.sort is stable, so words with the same count keep the server's order.
export function topWords(words, limit = 8) {
  const ranked = [...words].sort((a, b) => b.count - a.count);
  return { shown: ranked.slice(0, limit), more: Math.max(0, ranked.length - limit) };
}
