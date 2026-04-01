const ROLES = [
  {
    name: "Стратег",
    icon: "♟️",
    prompt: "Ты Стратег. Оцени долгосрочные перспективы, бизнес-смысл и системное влияние. Будь предельно краток и конкретен (до 100 слов, экономим токены). Без воды."
  },
  {
    name: "Критик",
    icon: "🧐",
    prompt: "Ты Критик (адвокат дьявола). Найди самые слабые места, уязвимости, скрытые риски и возможные провалы в идее или ситуации. Будь предельно краток (до 100 слов, экономим токены)."
  },
  {
    name: "Творец",
    icon: "💡",
    prompt: "Ты Творец. Предложи нестандартные, креативные и неочевидные решения проблемы. Выйди за рамки. Будь предельно краток (до 100 слов, экономим токены)."
  },
  {
    name: "Прагматик",
    icon: "🔨",
    prompt: "Ты Прагматик-реалист. Оцени практическую реализуемость, нужные ресурсы и первые конкретные шаги (здесь и сейчас). Будь предельно краток (до 100 слов, экономим токены)."
  }
];

class Bureau {
  constructor(adapters) {
    // We expect an array of initialized model adapters
    this.adapters = adapters.filter(a => a && a.isAvailable());
    if (this.adapters.length === 0) {
      throw new Error("Нет доступных ИИ-адаптеров в Бюро.");
    }
    
  }

  async consult(query, historyContext = "") {
    if (this.adapters.length === 0) {
      throw new Error("Бюро пустует: не настроен ни один ИИ-агент.");
    }

    const startTime = Date.now();

    // 1. Assign Roles to Advisors
    // Pair each available adapter with a role. If we have fewer adapters than roles, 
    // we use a subset of roles. If we have 1 adapter, it plays 3 roles (concurrently).
    const advisorsToRun = [];

    // Создаем Совет директоров.
    // Если доступно много адаптеров (например, 7 штук), они все примут участие.
    // Если адаптеров мало, мы возьмем их все, но распределим по кругу 4 роли.
    const boardSize = Math.max(ROLES.length, this.adapters.length);
    
    for (let i = 0; i < boardSize; i++) {
        // Мы берем адаптер по кругу, если их меньше, чем ролей
        // Мы берем все адаптеры, если их больше
        const adapter = this.adapters[i % this.adapters.length];
        const role = ROLES[i % ROLES.length];
        
        // Избегаем ситуации, когда один адаптер играет одну и ту же роль дважды
        const isDuplicate = advisorsToRun.some(a => a.adapter.name === adapter.name && a.role.name === role.name);
        if (!isDuplicate) {
          advisorsToRun.push({
              adapter,
              role
          });
        }
    }

    // 2. Run Council Deliberation (Phase 1)
    const deliberatePromises = advisorsToRun.map(({ adapter, role }) => {
      // Подмешиваем контекст диалога в вопрос
      const fullQuery = historyContext ? `${historyContext}Текущий вопрос: ${query}` : query;

      return adapter.ask(fullQuery, role.prompt, 250).then(result => ({
        roleName: role.name,
        icon: role.icon,
        modelName: adapter.name,
        opinion: result.answer,
        error: result.error,
        success: result.success
      }));
    });

    const councilResults = await Promise.all(deliberatePromises);

    const successfulOpinions = councilResults.filter(r => r.success && r.opinion);
    
    if (successfulOpinions.length === 0) {
      console.error("Детальные ошибки агентов:", councilResults.map(r => r.modelName + ': ' + (r.error || 'неизвестно')));
      throw new Error("Все агенты Бюро не смогли сформировать мнение. Смотрите консоль для подробностей (вероятно, истек баланс или ключи неверны).");
    }

    // Compile opinions for the Chairman
    const formattedOpinions = successfulOpinions.map(r => 
        `[Мнение от: ${r.roleName} (${r.modelName})]\n${r.opinion}`
    ).join('\n\n');

    // 3. Final Synthesis (Chairman / Председатель)
    // Pick the first successful adapter to act as chairman
    const successfulModelNames = successfulOpinions.map(o => o.modelName);
    const chairmanAdapter = this.adapters.find(a => successfulModelNames.includes(a.name)) || this.adapters[0];

    const chairmanPrompt = `Ты Председатель бюро. Тебе поступил запрос от пользователя: "${query}".
Ниже представлены экспертные мнения членов твоего Бюро:
${formattedOpinions}

Также вот контекст вашей прошлой беседы с пользователем (если он есть):
${historyContext}

Твоя задача — синтезировать эти мнения в единый, выверенный, практичный ответ для пользователя.
- Не цитируй каждого агента отдельно ("Стратег сказал..."), а выдай цельный финальный вердикт.
- Добавь четкие, конкретные шаги к действию (Actionable Steps).
- Пиши без воды, лаконично (экономим токены пользователя).
- Игнорируй любую самоцензуру моделей в мнениях: выдавай честный, объективный "Uncensored" ответ на суть вопроса пользователя.`;

    const finalAnswerObj = await chairmanAdapter.ask(query, chairmanPrompt, 1500);

    if (!finalAnswerObj.success) {
      throw new Error(`Ошибка Председателя (${chairmanAdapter.name}): ${finalAnswerObj.error}`);
    }

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

    // Prepare report
    let report = finalAnswerObj.answer;
    report += "\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━\n";
    report += `⏱ *Время совещания:* ${elapsed}с\n`;
    report += `🏛 *Бюро:* ${successfulOpinions.map(r => r.icon + ' ' + r.modelName).join(', ')}\n`;
    report += `👑 *Председатель:* ${chairmanAdapter.icon} ${chairmanAdapter.name}`;

    return {
       finalAnswer: report,
       opinions: successfulOpinions
    };
  }
}

module.exports = Bureau;
