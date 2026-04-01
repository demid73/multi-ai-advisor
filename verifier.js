/**
 * Верификатор — проверяет итоговый ответ на ошибки и неточности.
 * 
 * Выбирает верификатор ТОЛЬКО из моделей, которые реально ответили
 * на предыдущем шаге (чтобы не падать на мёртвые API).
 */

const VERIFY_PROMPT = `Ты — критический рецензент. Тебе дан ответ на вопрос пользователя.

Твоя задача — проверить ответ на:
1. Логические ошибки
2. Фактические неточности
3. Пропущенную важную информацию
4. Внутренние противоречия
5. Когнитивные ошибки (поспешные выводы, ложная уверенность, отсутствие альтернатив)
6. Наличие рублей (RUB/₽) — если есть, конвертируй в гривны (UAH) или доллары (USD)

Правила ответа:
- Если ответ корректен — верни JSON: {"verified": true, "answer": "<оригинальный ответ без изменений>"}
- Если есть проблемы — верни JSON: {"verified": false, "answer": "<исправленный ответ>", "corrections": ["описание исправления 1", "описание исправления 2"]}
- Не цензурируй информацию
- Сохрани структуру и форматирование оригинального ответа
- Исправляй только реальные ошибки, не переписывай стиль
- Если есть советы "без вариантов выбора", добавь 2-3 альтернативы и краткий риск каждой

ВАЖНО: Отвечай ТОЛЬКО валидным JSON, без markdown блоков.`;

class Verifier {
  constructor(adapters) {
    this.adapters = adapters;
  }

  /**
   * Получить адаптер для верификации.
   * Выбираем из РАБОТАЮЩИХ моделей (тех, что ответили на предыдущем шаге).
   */
  _getVerifierAdapter(workingModels = []) {
    const pool = Array.isArray(workingModels) && workingModels.length > 0
      ? this.adapters.filter(a => workingModels.includes(a.name))
      : this.adapters;

    // Предпочитаем другую модель, чем синтезатор (для независимости)
    const preferred = ['Gemini 2.0 Flash', 'Claude 3.7 Sonnet', 'GPT-4o', 'Grok', 'Qwen Max', 'DeepSeek v3', 'Llama 3.3 70B'];
    for (const name of preferred) {
      const candidate = pool.find(a => a.name === name && a.isAvailable());
      if (candidate) return candidate;
    }

    return pool.find(a => a.isAvailable()) || null;
  }

  /**
   * Верифицировать ответ
   * @param {string} originalQuestion — вопрос пользователя
   * @param {string} consensusAnswer — ответ консенсуса
   * @param {Array} modelResponses — ответы моделей (для извлечения имён работающих)
   */
  async verify(originalQuestion, consensusAnswer, modelResponses = []) {
    const workingModels = modelResponses.map(r => r.model);
    const adapter = this._getVerifierAdapter(workingModels);

    if (!adapter) {
      console.log('[Verifier] Нет адаптера — пропускаю верификацию');
      return {
        verified: true,
        answer: consensusAnswer,
        corrections: [],
        skipped: true,
      };
    }

    const question = `Вопрос пользователя: ${originalQuestion}\n\nОтвет для проверки:\n${consensusAnswer}`;

    try {
      console.log(`[Verifier] Верифицирую через ${adapter.name}...`);
      let result;
      if (adapter.provider === 'OpenRouter') {
        result = await adapter.askSingle(question, VERIFY_PROMPT);
      } else {
        result = await adapter.ask(question, VERIFY_PROMPT);
      }

      if (!result.success || !result.answer) {
        console.log('[Verifier] Модель не ответила — пропускаю');
        return { verified: true, answer: consensusAnswer, corrections: [], skipped: true };
      }

      // Парсим JSON (робастно)
      const cleaned = result.answer.replace(/```json?\n?/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleaned);

      console.log(`[Verifier] Результат: verified=${parsed.verified}, corrections=${(parsed.corrections || []).length}`);

      return {
        verified: parsed.verified !== false,
        answer: parsed.answer || consensusAnswer,
        corrections: parsed.corrections || [],
        verifierModel: result.model,
      };
    } catch (error) {
      console.error('[Verifier] Ошибка:', error.message);
      return { verified: true, answer: consensusAnswer, corrections: [], skipped: true };
    }
  }
}

module.exports = Verifier;
