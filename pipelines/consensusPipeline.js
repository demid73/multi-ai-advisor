/**
 * Фаза 3: Статистический Консенсус и Вердикт
 * Агент 14 (Судья Консенсуса) принимает сжатые дебаты и выносит финальное решение.
 */

class ConsensusPipeline {
  constructor(agentRunner, contextManager) {
    this.runner = agentRunner;
    this.contextManager = contextManager;
  }

  async secureVerdict(chatId) {
    const session = this.contextManager.getSession(chatId);
    if (!session || session.debates.length === 0) {
      throw new Error("Невозможно вынести вердикт без истории дебатов (Фаза 2)");
    }

    console.log(`\n[Фаза 3] ⚖️ Вынесение вердикта.`);
    
    // Передаем Судье всю историю сжатых фактов Конфликта
    const judgeInput = {
      user_intent: session.trueIntent,
      debate_transcripts: session.debates
    };

    const judge = await this.runner.runAgent('judge', `Вынеси финальный вердикт: ${JSON.stringify(judgeInput)}`);

    // Записываем финальный вердикт
    session.lastVerdict = judge;

    // Очищаем кэш после успешного запроса
    // this.contextManager.clearSession(chatId); 

    return judge;
  }
}

module.exports = ConsensusPipeline;
