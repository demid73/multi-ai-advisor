/**
 * Механизм вызова конкретного агента.
 * Выбирает подходящую модель из пула адаптеров и выполняет API запрос.
 */
const { AGENT_PROMPTS } = require('./prompts');

class AgentRunner {
  constructor(adapters) {
    this.adapters = adapters || [];
  }

  /**
   * Получить список всех доступных моделей для конкретной роли, отсортированный по приоритету.
   */
  _selectAllAdaptersForRole(roleId) {
    const working = this.adapters.filter(a => typeof a.isAvailable === 'function' ? a.isAvailable() : false);
    if (working.length === 0) return [];

    let candidates = [];
    if (roleId === 'uncensored' || roleId === 'skeptic') {
      candidates = working.filter(a => ['Grok', 'Ollama', 'xAI', 'DeepSeek v3'].includes(a.name));
      if (candidates.length > 0) return candidates;
    }

    if (roleId === 'socratic' || roleId === 'spin' || roleId === 'jtbd') {
      candidates = working.filter(a => ['Groq', 'Gemini 2.0 Flash', 'Claude 3.5 Haiku'].includes(a.name));
      if (candidates.length > 0) return candidates;
    }

    // Дефолтно собираем все, но мощные ставим первыми
    const strongNames = ['GPT-4o', 'Claude 3.7 Sonnet', 'Gemini 2.0 Flash'];
    const strong = working.filter(a => strongNames.includes(a.name));
    const others = working.filter(a => !strongNames.includes(a.name));
    return [...strong, ...others];
  }

  async runAgent(roleId, inputData) {
    const systemPrompt = AGENT_PROMPTS[roleId];
    if (!systemPrompt) {
      throw new Error(`[AgentRunner] Неизвестная роль агента: ${roleId}`);
    }

    const availableAdapters = this._selectAllAdaptersForRole(roleId);
    if (availableAdapters.length === 0) {
      throw new Error(`[AgentRunner] Нет доступных моделей для роли ${roleId}`);
    }

    let lastError = null;

    for (const adapter of availableAdapters) {
      console.log(`[🤖 АГЕНТ: ${roleId.toUpperCase()}] Стартует попытка на базе: ${adapter.name}`);

      try {
        const maxTokens = (roleId === 'judge' || roleId === 'business') ? 4096 : 2048;
        const timeoutMs = 30000;
        
        const response = await Promise.race([
          adapter.ask(inputData, systemPrompt, maxTokens),
          new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout of ${timeoutMs}ms exceeded`)), timeoutMs))
        ]);

        if (!response || !response.success || !response.answer) {
           console.warn(`[AgentRunner] Сбой модели ${adapter.name} для ${roleId}: ${response?.error || 'Unknown error'}. Пробуем следующую...`);
           lastError = response;
           continue; // Fallback to next provider
        }

        let cleanedText = response.answer.replace(/```json/gi, '').replace(/```/g, '').trim();
        const jsonMatch = cleanedText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
           cleanedText = jsonMatch[0];
        }

        const parsed = JSON.parse(cleanedText);
        
        parsed._meta = {
          role: roleId,
          modelUsed: adapter.name,
          timeMs: response.timeMs
        };

        return parsed;
      } catch (e) {
        console.warn(`[AgentRunner] Ошибка выполнения модели ${adapter && adapter.name} для ${roleId}:`, e.message);
        lastError = { error: e.message };
        continue; // Fallback to next provider
      }
    }

    console.error(`[AgentRunner] ВСЕ ПРОВАЙДЕРЫ УПАЛИ ДЛЯ РОЛИ ${roleId}`);
    return { 
      error: 'All LLM Providers Failed', 
      raw: lastError,
      _meta: { role: roleId, failed: true }
    };
  }
}

module.exports = AgentRunner;
