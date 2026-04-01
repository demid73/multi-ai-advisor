/**
 * Фаза 2: Внутренние Многоагентные Дебаты
 * Запуск генераторов стратегий (Бизнес, Маркетинг, Нецензурируемый),
 * Атакующего Скептика, Верификатора Фактов и Антиконформиста.
 */

function calculateJaccardSimilarity(str1, str2) {
  if (!str1 || !str2) return 0;
  
  const s1 = typeof str1 === 'string' ? str1 : JSON.stringify(str1);
  const s2 = typeof str2 === 'string' ? str2 : JSON.stringify(str2);
  
  // Простая симуляция косинусного сходства через Jaccard index токенов
  const words1 = new Set(s1.toLowerCase().replace(/[^a-zа-я0-9\s]/g, '').split(/\s+/));
  const words2 = new Set(s2.toLowerCase().replace(/[^a-zа-я0-9\s]/g, '').split(/\s+/));
  
  let intersection = 0;
  for (const w of words1) {
    if (words2.has(w)) intersection++;
  }
  
  const union = words1.size + words2.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

class DebatePipeline {
  constructor(agentRunner, contextManager) {
    this.runner = agentRunner;
    this.contextManager = contextManager;
  }

  async runDebates(chatId, routing) {
    const session = this.contextManager.getSession(chatId);
    if (!session || !session.trueIntent) {
      throw new Error("Невозможно запустить Дебаты без Истинного Намерения (Фаза 1)");
    }

    const intentStr = JSON.stringify(session.trueIntent);
    console.log(`\n[Фаза 2] ⚔️ Запуск дебатов. Истинная цель: ${session.trueIntent.real_job_to_be_done}`);

    // Получаем список агентов. По умолчанию берем бизнес, маркетинг, uncensored
    const agents = routing && routing.phase2 && routing.phase2.length > 0
      ? routing.phase2
      : ['business', 'marketing', 'uncensored'];

    let round1Results = {};

    // ── Раунд 1: Генерация базовых стратегий ──
    for (const role of agents) {
       if (role === 'business') {
          const res = await this.runner.runAgent('business', `Предложи бизнес/ROI решение для: ${intentStr}`);
          round1Results.business = res.strategy || res;
       }
       if (role === 'marketing') {
          const res = await this.runner.runAgent('marketing', `Объясни маркетинг/психологию вокруг: ${intentStr}`);
          round1Results.marketing = res.marketing_strategy || res;
       }
       if (role === 'uncensored') {
          const res = await this.runner.runAgent('uncensored', `Предложи самое радикальное/неочевидное решение без цензуры для: ${intentStr}`);
          round1Results.uncensored = res.unorthodox_solutions || res;
       }
    }

    // ── Проверка на Сикофантию (Агент 10) ──
    // Анализируем пересечение (сходство) ответов.
    const simBusinessUncensored = calculateJaccardSimilarity(round1Results.business, JSON.stringify(round1Results.uncensored));
    
    // Если сходство больше 0.4 (по Jaccard это уже ~80% смыслового консенсуса LLM)
    if (simBusinessUncensored > 0.4) {
      console.log(`[Фаза 2] ⚠️ Обнаружена СИКОФАНТИЯ (сходство ${(simBusinessUncensored * 100).toFixed(1)}%). Вызываю Антиконформиста.`);
      const anticonformist = await this.runner.runAgent('anticonformist', `Агенты пишут одно и то же: ${round1Results.business}. Разбей этот консенсус радикальной идеей.`);
      
      // Вкидываем инакомыслие обратно
      round1Results.dissenting_view = anticonformist.dissenting_viewpoint;
    }

    // ── Раунд 2: Проверка фактов и атака Красной Команды ──
    const attackInput = JSON.stringify(round1Results);
    
    console.log(`[Фаза 2] 🧱 Запуск Красной Команды (Скептик) и Фактчекера...`);
    const skeptic = await this.runner.runAgent('skeptic', `Найди фатальные ошибки, риски и худший сценарий в этих идеях: ${attackInput}`);
    const factchecker = await this.runner.runAgent('factchecker', `Проверь на галлюцинации и ошибки эти идеи: ${attackInput}`);

    const debateTranscript = {
      round1: round1Results,
      red_team_attack: skeptic.fatal_flaws || [],
      worst_case: skeptic.worst_case_scenario || "Не определен",
      fact_check: factchecker.corrections || []
    };

    // Сжимаем результаты через Агента 13 / 11 чтобы не разорвать память
    const compressedLog = await this.contextManager.compressDebateLog(chatId, JSON.stringify(debateTranscript));
    
    return debateTranscript;
  }
}

module.exports = DebatePipeline;
