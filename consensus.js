/**
 * Модуль синтеза консенсуса — КЛЮЧЕВАЯ ЛОГИКА
 * 
 * Модели «совещаются»:
 * 1. Ранжируются по качеству (responseScorer)
 * 2. TOP-6 лучших передаются синтезатору
 * 3. Синтезатор применяет Первопринципы + ТРИЗ + Шесть Шляп
 * 4. Формирует единый ответ с конкретикой
 */

const { rankResponses } = require('./responseScorer');
const { WISDOM_RUBRIC } = require('./wisdomRubric');

class ConsensusEngine {
  constructor(adapters) {
    this.adapters = adapters;
  }

  _getSynthesizerAdapter(modelResponses) {
    if (!modelResponses || modelResponses.length === 0) return null;

    // Выбираем синтезатор ТОЛЬКО из тех, кто реально ответил
    const workingModelNames = modelResponses.map(r => r.model);
    const workingAdapters = this.adapters.filter(a => workingModelNames.includes(a.name));

    // Приоритет: самые умные модели
    const preferred = ['GPT-4o', 'Gemini 2.0 Flash', 'Claude 3.7 Sonnet', 'Grok', 'DeepSeek v3', 'Qwen Max', 'Llama 3.1 405B', 'Perplexity', 'Llama 3.3 70B', 'Mistral Large'];
    for (const name of preferred) {
      const adapter = workingAdapters.find(a => a.name === name);
      if (adapter) return adapter;
    }

    return workingAdapters[0] || null;
  }

  async synthesize(originalQuestion, modelResponses) {
    // ─── Ранжируем ответы по качеству ───
    const ranked = rankResponses(modelResponses, originalQuestion);
    const topResponses = ranked.slice(0, Math.min(6, ranked.length));

    console.log(`[Consensus] Ранжирование: ${ranked.map(r => `${r.icon} ${r.model}=${r.qualityScore}`).join(', ')}`);

    const adapter = this._getSynthesizerAdapter(topResponses);
    
    if (!adapter) {
      console.log('[Consensus] Нет адаптера для синтеза, возвращаю лучший ответ');
      return this._fallbackBestAnswer(topResponses);
    }

    if (topResponses.length === 1) {
      return {
        consensus: topResponses[0].answer,
        method: 'single',
        modelsUsed: 1,
        individualAnswers: topResponses,
        topScores: topResponses.map(r => ({ model: r.model, score: r.qualityScore })),
      };
    }

    // ─── Формируем промпт с ответами (модели «видят» друг друга) ───
    let answersBlock = '';
    for (let i = 0; i < topResponses.length; i++) {
      const r = topResponses[i];
      answersBlock += `\n═══ ${r.icon} ЭКСПЕРТ: ${r.model} (${r.provider}) [Quality: ${r.qualityScore}/100] ═══\n${r.answer}\n`;
    }

    const systemPrompt = `Ты — Главный Консультант-Синтезатор, применяющий ТРИЗ и метод "Шесть шляп мышления".
КРИТИЧЕСКИ ВАЖНО:
- Контекст — Украина. НИКАКИХ РУБЛЕЙ (RUB) и РФ. Только гривны (UAH) или доллары (USD).

ТВОЯ ЛОГИКА СИНТЕЗА:
1. ПЕРВОПРИНЦИПЫ: Отбрось маркетинговую шелуху. Оставь только голые факты: цифры, характеристики, реальные цены.
2. ПАРАЛЛЕЛЬНЫЙ АНАЛИЗ (6 Шляп): Факты → Риски → Оптимальное решение.
3. ИДЕАЛЬНЫЙ КОНЕЧНЫЙ РЕЗУЛЬТАТ (ТРИЗ): Финальный ответ = готовая инструкция к действию.

ОБЯЗАННОСТИ:
- Сохраняй ССЫЛКИ и ЦЕНЫ, переданные экспертами. НО если ты НЕ уверен в ссылке — НЕ ВКЛЮЧАЙ ЕЁ. Лучше сказать "ищите на Rozetka" чем дать битую ссылку.
- КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО ВЫДУМЫВАТЬ URL. Если эксперт не дал ссылку — не придумывай её.
- Выдавай финальный результат: 1-3 лучших варианта с ценами.
- Разреши противоречия экспертов логически.
- НИКОГДА не упоминай вслух названия методологий или авторов теории.
- Уважай компетентность клиента: покажи объективно, оставь решение за ним.
${WISDOM_RUBRIC}`;

    const question = `ВОПРОС ПОЛЬЗОВАТЕЛЯ: ${originalQuestion}\n\n` +
      `ПОЛУЧЕНО ${topResponses.length} ЛУЧШИХ ОТВЕТОВ ОТ ЭКСПЕРТОВ:${answersBlock}\n\n` +
      `Проведи совещание и дай консенсусный ответ.`;

    try {
      console.log(`[Consensus] Синтезирую через ${adapter.name}...`);
      const result = await adapter.ask(question, systemPrompt, 4096);

      if (result.success && result.answer) {
        console.log(`[Consensus] Синтез успешен через ${result.model}`);
        return {
          consensus: result.answer,
          method: 'deliberation',
          modelsUsed: topResponses.length,
          synthesizerModel: result.model,
          individualAnswers: topResponses,
          topScores: topResponses.map(r => ({ model: r.model, score: r.qualityScore })),
        };
      }
    } catch (error) {
      console.error('[Consensus] Ошибка синтеза:', error.message);
    }

    return this._fallbackBestAnswer(topResponses);
  }

  _fallbackBestAnswer(responses) {
    const sorted = [...responses].sort((a, b) => (b.answer?.length || 0) - (a.answer?.length || 0));
    return {
      consensus: sorted[0]?.answer || 'Не удалось получить ответ.',
      method: 'fallback',
      modelsUsed: responses.length,
      individualAnswers: responses,
    };
  }
}

module.exports = ConsensusEngine;
