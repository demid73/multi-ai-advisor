/**
 * Фаза 1: Выявление латентных намерений
 * Четыре аналитических агента параллельно деконструируют запрос пользователя.
 */

class IntentPipeline {
  constructor(agentRunner, contextManager) {
    this.runner = agentRunner;
    this.contextManager = contextManager;
  }

  /**
   * Запуск Фазы 1
   * @param {string} chatId 
   * @param {string} userQuery - исходный вопрос пользователя
   * @param {Object} routing - решение Оркестратора о том, какие агенты нужны
   * @returns {Object} JSON объект с синтезированным "Истинным Намерением"
   */
  async extractIntent(chatId, userQuery, routing) {
    console.log(`\n[Фаза 1] 🧠 Запуск диагностики намерений. Запрос: "${userQuery}"`);
    
    // Получаем контекст прошлых сессий
    const history = this.contextManager.getHistoryContext(chatId);
    const fullQuery = `[ИСТОРИЯ ДИАЛОГА]\n${history}\n\n[НОВЫЙ ЗАПРОС]\n${userQuery}`;

    const agents = routing && routing.phase1 && routing.phase1.length > 0 
      ? routing.phase1 
      : ['socratic', 'spin', 'jtbd', 'profiler']; // fallback
    
    // Последовательный или параллельный запуск
    const results = {};
    for (const role of agents) {
      if (role === 'socratic') results.socratic = await this.runner.runAgent('socratic', `Оспорь это: "${fullQuery}"`);
      if (role === 'spin') results.spin = await this.runner.runAgent('spin', `Примени SPIN к: "${fullQuery}"`);
      if (role === 'jtbd') results.jtbd = await this.runner.runAgent('jtbd', `Найди работу для: "${fullQuery}"`);
      if (role === 'profiler') results.profiler = await this.runner.runAgent('profiler', `Найди искажения в: "${fullQuery}"`);
    }

    // Синтезируем Истинное Намерение (True Intent Object)
    const trueIntent = {
      base_query: userQuery,
      real_job_to_be_done: (results.jtbd && results.jtbd.core_job) || "Не определено",
      friction_point: (results.jtbd && results.jtbd.friction_point) || "Не определено",
      cognitive_blocks: (results.profiler && results.profiler.cognitive_biases) || [],
      victim_score: (results.profiler && results.profiler.victim_mentality_score) || 0,
      socratic_challenge: (results.socratic && results.socratic.analysis) || "Нет вызова",
      clarification_questions: (results.spin && results.spin.questions_to_user) || [],
      implications_of_inaction: (results.spin && results.spin.implications) || []
    };

    console.log(`[Фаза 1] Анализ завершен. Истинная цель: ${trueIntent.real_job_to_be_done}`);

    // Сохраняем в контекстный менеджер
    this.contextManager.setTrueIntent(chatId, userQuery, trueIntent);

    return trueIntent;
  }
}

module.exports = IntentPipeline;
