/**
 * Анализатор вопроса:
 * 1. Определяет нужны ли уточнения
 * 2. Оценивает сложность → подбирает оптимальное количество токенов
 */

const ANALYZE_PROMPT = `Ты — психолог-аналитик и архитектор выбора (Nudge / Канеман / Шварц). Оцени вопрос пользователя.

ГЛАВНАЯ ЦЕЛЬ: Снизить когнитивную нагрузку (Система 1 по Канеману). Пользователь ненавидит открытые вопросы, где нужно думать. В 90% случаев возвращай ready: true (Правило 90/10).

КОГДА ЗАДАВАТЬ ВОПРОСЫ (ready: false):
Только если без сужения воронки ответ будет бесполезным абстрактным шумом.
ПРАВИЛО "ОПТИМАЛЬНОЙ АРХИТЕКТУРЫ ВЫБОРА" (Nudge): Если ты задаешь вопрос, он ОБЯЗАН содержать 2-3 готовых вектора, а НЕ открытый вопрос.
ЗАПРЕЩЕНО: "Какой у вас бюджет?", "Какие функции вам нужны?"
ПРАВИЛЬНО: "Вам нужен вариант до $100, или смотрим премиум до $500?"

УСТРАНЕНИЕ ПАРАДОКСА ВЫБОРА (Шварц): Если пользователь просит "посоветуй" — анализатор обязан сузить воронку так, чтобы Консенсус выдал ровно 3 категории: "Лучший бюджетный", "Золотая середина", "Премиум".

КОГДА НЕ ЗАДАВАТЬ ВОПРОСЫ (ready: true):
Если вопрос конкретен, либо ты можешь сам достроить недостающие детали по здравому смыслу, опираясь на большинство людей.

ЗАДАЧА: Верни JSON объект.

ПОЛЕ "ready": true (отвечать сразу) или false (нужны уточнения).

ПОЛЕ "questions" (массив строк):
- Если ready=false, СТРОГО 1-2 вопроса с ГОТОВЫМИ ВАРИАНТАМИ ОТВЕТА (выбор A, B или C).
- Если ready=true, пустой массив [].

ПОЛЕ "complexity": "simple", "medium" или "complex".

ПРИМЕР 1:
Вопрос: "Какой электросамокат выбрать?"
Ответ: {"ready": false, "questions": ["Ищем сверх-дешевый (до 15к), оптимальный для города (до 30к) или мощный внедорожник?", "Вам важен легкий вес (таскать в метро) или огромная батарея (редко заряжать)?"], "complexity": "medium"}

ОТВЕЧАЙ ТОЛЬКО JSON форматом. Никакого текста вокруг JSON.`;

// Количество токенов по уровню сложности
const TOKEN_LIMITS = {
  simple: 512,
  medium: 1536,
  complex: 4096,
};

class Analyzer {
  constructor(adapters) {
    this.adapters = adapters;
  }

  _getAnalyzerAdapter() {
    // Предпочитаем Groq — быстрый и бесплатный
    const groq = this.adapters.find(a => a.provider === 'Groq' && a.isAvailable());
    if (groq) return groq;
    return this.adapters.find(a => {
      const avail = typeof a.isAvailable === 'function' ? a.isAvailable() : false;
      return avail;
    }) || null;
  }

  async analyze(question) {
    const adapter = this._getAnalyzerAdapter();
    if (!adapter) {
      console.log('[Analyzer] Нет доступного адаптера, пропускаю анализ');
      return { ready: true, maxTokens: TOKEN_LIMITS.medium, complexity: 'medium', questions: [] };
    }

    try {
      console.log(`[Analyzer] Анализирую вопрос через ${adapter.name}...`);
      const result = await adapter.ask(question, ANALYZE_PROMPT, 256);

      if (!result.success || !result.answer) {
        console.log(`[Analyzer] Ошибка модели (${adapter.name}):`, result.error || 'Пустой ответ');
        return { ready: true, maxTokens: TOKEN_LIMITS.medium, complexity: 'medium', questions: [] };
      }

      console.log('[Analyzer] Ответ модели:', result.answer.substring(0, 200));

      // Парсим JSON — пробуем несколько способов
      let parsed;
      const raw = result.answer.trim();

      // Способ 1: прямой парсинг
      try {
        parsed = JSON.parse(raw);
      } catch {
        // Способ 2: убрать markdown обёртку
        const cleaned = raw.replace(/```json?\s*/gi, '').replace(/```\s*/g, '').trim();
        try {
          parsed = JSON.parse(cleaned);
        } catch {
          // Способ 3: найти JSON в тексте
          const jsonMatch = raw.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            parsed = JSON.parse(jsonMatch[0]);
          } else {
            console.log('[Analyzer] Не удалось спарсить JSON');
            return { ready: true, maxTokens: TOKEN_LIMITS.medium, complexity: 'medium', questions: [] };
          }
        }
      }

      const complexity = parsed.complexity || 'medium';
      const maxTokens = TOKEN_LIMITS[complexity] || TOKEN_LIMITS.medium;

      const needsClarification = parsed.ready === false
        && Array.isArray(parsed.questions)
        && parsed.questions.length > 0;

      console.log(`[Analyzer] Сложность: ${complexity}, Токены: ${maxTokens}, Уточнения: ${needsClarification ? parsed.questions.length : 'нет'}`);

      return {
        ready: !needsClarification,
        questions: needsClarification ? parsed.questions.slice(0, 3) : [],
        maxTokens,
        complexity,
      };
    } catch (error) {
      console.error('[Analyzer] Ошибка:', error.message);
      return { ready: true, maxTokens: TOKEN_LIMITS.medium, complexity: 'medium', questions: [] };
    }
  }

  buildEnrichedQuestion(originalQuestion, clarifications) {
    if (!clarifications || clarifications.length === 0) {
      return originalQuestion;
    }
    let enriched = `Оригинальный вопрос: ${originalQuestion}\n\nУточнения от пользователя:\n`;
    for (const c of clarifications) {
      enriched += `- Вопрос: ${c.question}\n  Ответ: ${c.answer}\n`;
    }
    enriched += '\nДай ответ с учётом всех уточнений.';
    return enriched;
  }
}

module.exports = Analyzer;
