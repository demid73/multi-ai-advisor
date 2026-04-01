/**
 * Агент 13: Инженер Контекста
 * Архитектура "без сохранения состояния" (Stateless) для обхода лимита токенов
 * в Telegram и предотвращения "context rot".
 *
 * Принимает огромные транскрипты бесед и сжимает их в емкие JSON-объекты.
 */
const AgentRunner = require('../agents/agentRunner');

class ContextManager {
  constructor(adapters) {
    this.runner = new AgentRunner(adapters);
    // Кэшируем контекстные сессии по chatId
    this.sessions = new Map();
  }

  /**
   * Получить текущее сжатое состояние сессии (Истинное Намерение)
   */
  getSession(chatId) {
    if (!this.sessions.has(chatId)) {
      this.sessions.set(chatId, {
        originalQuery: null,
        trueIntent: null,     // Результат Фазы 1
        debates: [],          // Краткая выжимка дебатов
        lastVerdict: null,    // Результат Фазы 3
      });
    }
    return this.sessions.get(chatId);
  }

  getHistoryContext(chatId) {
    const session = this.getSession(chatId);
    if (!session.debates || session.debates.length === 0) return "Нет предыдущего контекста беседы.";

    let ctx = "ПРЕДЫДУЩИЙ КОНТЕКСТ ДИАЛОГА:\n";
    session.debates.forEach((d, i) => {
       ctx += `Раунд ${i+1}:\nФакты: ${JSON.stringify(d.facts)}\nКонфликт: ${d.conflict}\n\n`;
    });
    if (session.lastVerdict) {
       ctx += `Последнее решение (Судья): ${session.lastVerdict}\n`;
    }
    return ctx;
  }

  /**
   * Сжать массив транскриптов дебатов с помощью Агента 11 (Аналитик Синтеза)
   * или Агента 13, если требуется.
   *
   * @param {string} rawDebateText — длинный текст споров между моделями.
   */
  async compressDebateLog(chatId, rawDebateText) {
    const session = this.getSession(chatId);
    
    // Вызываем логику Аналитика Синтеза (Агент 11)
    const compressedData = await this.runner.runAgent('synthesis', `Сжимай текст: ${rawDebateText}`);
    
    if (!compressedData.error) {
       session.debates.push({
           facts: compressedData.compressed_facts || ["Нет сжатых фактов"],
           conflict: compressedData.core_conflict || "Конфликт не определен",
       });
    } else {
       // FALLBACK: если Агент 11 упал по таймауту или ошибке JSON - добавляем сырые обрезки
       session.debates.push({
           facts: ["(Фолбэк) Ошибка сжатия. Сырые данные:", rawDebateText.substring(0, 300)],
           conflict: "Аналитик Синтеза недоступен (таймаут или сбой)"
       });
    }
    
    // Ограничиваем историю чтобы не раздувать память
    if (session.debates.length > 3) {
        session.debates.shift();
    }
    
    return session.debates;
  }

  /**
   * Сохранить извлеченное намерение (Итог Фазы 1).
   */
  setTrueIntent(chatId, query, intentJson) {
     const session = this.getSession(chatId);
     session.originalQuery = query;
     session.trueIntent = intentJson;
     return session;
  }

  /**
   * Очистить историю для нового запроса (когда Судья вынес вердикт).
   */
  clearSession(chatId) {
     this.sessions.delete(chatId);
  }
}

module.exports = ContextManager;
