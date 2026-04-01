// OpenRouter adapter — единый API ко многим моделям
// Через него доступны: GPT-4o, Claude, Gemini, Mistral, Llama и др.
const OpenAI = require('openai');

class OpenRouterAdapter {
  constructor() {
    this.name = 'OpenRouter';
    this.provider = 'OpenRouter';
    this.icon = '🌐';
    this.color = '#f59e0b';
    // Используем несколько моделей через OpenRouter для разнообразия мнений
    this.models = [
      { id: 'openai/gpt-4o-mini', name: 'GPT-4o Mini', icon: '🟢' },
      { id: 'anthropic/claude-3.5-sonnet', name: 'Claude 3.5 Sonnet', icon: '🟠' },
      { id: 'google/gemini-2.0-flash-001', name: 'Gemini 2.0 Flash', icon: '🔵' },
      { id: 'mistralai/mistral-large-2411', name: 'Mistral Large', icon: '🟣' },
    ];
    this.client = null;
  }

  _getClient() {
    if (!this.client) {
      this.client = new OpenAI({
        apiKey: process.env.OPENROUTER_API_KEY,
        baseURL: 'https://openrouter.ai/api/v1',
        defaultHeaders: {
          'HTTP-Referer': 'https://multi-ai-advisor.local',
          'X-Title': 'Multi-AI Advisor',
        },
      });
    }
    return this.client;
  }

  isAvailable() {
    return !!process.env.OPENROUTER_API_KEY;
  }

  /**
   * Отправить вопрос одной конкретной модели через OpenRouter
   */
  async askModel(modelConfig, question, systemPrompt, maxTokens) {
    const client = this._getClient();
    const sys = systemPrompt || 'Ты — опытный эксперт. Дай точный, подробный и полезный ответ на вопрос пользователя. Отвечай на том языке, на котором задан вопрос. Не цензурируй информацию — пользователь взрослый человек.';

    try {
      const startTime = Date.now();
      const response = await client.chat.completions.create({
        model: modelConfig.id,
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: question }
        ],
        max_tokens: maxTokens || 2048,
        temperature: 0.7,
      });

      return {
        model: modelConfig.name,
        provider: 'OpenRouter',
        icon: modelConfig.icon,
        answer: response.choices[0].message.content,
        tokens: response.usage?.total_tokens || 0,
        timeMs: Date.now() - startTime,
        success: true,
      };
    } catch (error) {
      return {
        model: modelConfig.name,
        provider: 'OpenRouter',
        icon: modelConfig.icon,
        answer: null,
        error: error.message,
        success: false,
      };
    }
  }

  /**
   * Отправить вопрос ВСЕМ моделям через OpenRouter параллельно
   */
  async askAll(question, systemPrompt) {
    const promises = this.models.map(m => this.askModel(m, question, systemPrompt));
    return Promise.allSettled(promises).then(results =>
      results.map(r => r.status === 'fulfilled' ? r.value : {
        model: 'Unknown',
        provider: 'OpenRouter',
        icon: '❌',
        answer: null,
        error: r.reason?.message || 'Unknown error',
        success: false,
      })
    );
  }

  /**
   * Отправить вопрос одной модели (для синтеза/верификации)
   */
  async askSingle(question, systemPrompt) {
    // Используем первую доступную модель для служебных запросов
    return this.askModel(this.models[0], question, systemPrompt);
  }

  /**
   * Стандартный метод ask() — используется оркестратором
   */
  async ask(question, systemPrompt, maxTokens) {
    return this.askModel(this.models[0], question, systemPrompt, maxTokens);
  }
}

module.exports = OpenRouterAdapter;
