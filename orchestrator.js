/**
 * Оркестратор — отправляет вопрос всем доступным моделям параллельно
 */

class Orchestrator {
  constructor(adapters) {
    this.adapters = adapters;
  }

  /**
   * Получить список доступных моделей
   */
  async getAvailableModels() {
    const models = [];
    for (const adapter of this.adapters) {
      const available = typeof adapter.isAvailable === 'function'
        ? await adapter.isAvailable()
        : false;
      if (available) {
        models.push({ name: adapter.name, provider: adapter.provider, icon: adapter.icon });
      }
    }
    return models;
  }

  /**
   * Отправить вопрос всем моделям параллельно
   * @param {string} question - вопрос
   * @param {string} systemPrompt - системный промпт (опционально)
   * @param {number} maxTokens - адаптивный лимит токенов
   * @param {function} onProgress - callback(response, completedCount)
   */
  async askAll(question, systemPrompt, maxTokens, onProgress) {
    const available = [];
    for (const adapter of this.adapters) {
      const isAvail = typeof adapter.isAvailable === 'function'
        ? await adapter.isAvailable()
        : false;
      if (isAvail) available.push(adapter);
    }

    const results = [];
    let completed = 0;

    const promises = available.map(adapter =>
      adapter.ask(question, systemPrompt, maxTokens)
        .then(response => {
          results.push(response);
          completed++;
          if (onProgress) onProgress(response, completed);
          return response;
        })
        .catch(error => {
          const failedResult = {
            model: adapter.name,
            provider: adapter.provider,
            icon: adapter.icon,
            answer: null,
            error: error.message,
            success: false,
          };
          results.push(failedResult);
          completed++;
          if (onProgress) onProgress(failedResult, completed);
          return failedResult;
        })
    );

    await Promise.allSettled(promises);

    const successful = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);

    return { all: results, successful, failed, total: available.length };
  }
}

module.exports = Orchestrator;
