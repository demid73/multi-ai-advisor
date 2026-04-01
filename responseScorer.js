/**
 * Лёгкий ранкер ответов для повышения качества консенсуса.
 * Оценивает практичность, конкретику и проверяемость.
 * 
 * Шкала: 0–100
 * - 0–30: мусор / отказ / вода
 * - 31–60: средний ответ
 * - 61–100: конкретный, с фактами, ценами, ссылками
 */

function countMatches(text, regex) {
  if (!text) return 0;
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Оценить один ответ модели
 * @param {Object} response — объект { model, answer, ... }
 * @param {string} question — вопрос пользователя
 * @returns {number} 0–100
 */
function scoreResponse(response, question = '') {
  const answer = (response?.answer || '').trim();
  const lower = answer.toLowerCase();
  const questionLower = (question || '').toLowerCase();

  // База: за факт наличия вменяемого ответа
  let score = answer.length > 80 ? 35 : answer.length > 20 ? 15 : 0;

  // ── Конкретика: числа / диапазоны / проценты / валюты ──
  score += Math.min(20, countMatches(answer, /\b\d+([.,]\d+)?\b/g) * 2);
  if (/\b(UAH|USD|\$|грн|долл|€|EUR)\b/i.test(answer)) score += 8;

  // ── Практичность: шаги / чеклисты / сравнения ──
  if (/(\n\s*[-•]\s+|\n\s*\d+[.)]\s+)/.test(answer)) score += 10;
  if (/(\bплюс\b|\bминус\b|\bpros?\b|\bcons?\b|\bриск\b|\bнедостат)/i.test(answer)) score += 6;

  // ── Проверяемость: ссылки ──
  const linkCount = countMatches(answer, /https?:\/\/[^\s)]+/g);
  score += Math.min(16, linkCount * 4);

  // ── Штрафы ──
  if (answer.length > 0 && answer.length < 120) score -= 10;
  if (/я не могу|не имею доступа|как ии|as an ai|i cannot|i can't/i.test(lower)) score -= 8;
  if (/\bRUB\b|₽|рубл/i.test(answer)) score -= 25; // антирубль

  // ── Релевантность: пересечение слов вопроса с ответом ──
  const questionTokens = questionLower
    .split(/[\s,.!?;:()"'`]+/)
    .filter(w => w.length > 4)
    .slice(0, 8);

  if (questionTokens.length > 0) {
    const overlaps = questionTokens.filter(t => lower.includes(t)).length;
    if (overlaps === 0) score -= 10;
    if (overlaps >= 2) score += 8;
  }

  return clamp(Math.round(score), 0, 100);
}

/**
 * Отранжировать массив ответов по качеству (лучшие первые)
 */
function rankResponses(responses, question) {
  return (responses || [])
    .map(r => ({ ...r, qualityScore: scoreResponse(r, question) }))
    .sort((a, b) => (b.qualityScore || 0) - (a.qualityScore || 0));
}

module.exports = {
  scoreResponse,
  rankResponses,
};
