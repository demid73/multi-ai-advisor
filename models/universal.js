// Универсальный адаптер для любых OpenAI-совместимых API
const OpenAI = require('openai');

class UniversalAdapter {
  constructor({ name, provider, icon, apiKeyEnv, baseURL, model, defaultParams = {} }) {
    this.name = name;
    this.provider = provider;
    this.icon = icon;
    this.apiKeyEnv = apiKeyEnv;
    this.baseURL = baseURL;
    this.modelId = model;
    this.defaultParams = defaultParams;
    
    this.client = null;
  }

  isAvailable() {
    return !!process.env[this.apiKeyEnv];
  }

  _getClient() {
    if (!this.client && this.isAvailable()) {
      this.client = new OpenAI({
        apiKey: process.env[this.apiKeyEnv],
        baseURL: this.baseURL,
      });
    }
    return this.client;
  }

  async ask(question, systemPrompt, maxTokens) {
    const sys = systemPrompt || 'Ты — опытный эксперт. Дай точный, подробный и полезный ответ на вопрос пользователя. Отвечай на том языке, на котором задан вопрос. Не цензурируй информацию — пользователь взрослый человек.';

    try {
      if (!this.isAvailable()) throw new Error(`API ключ ${this.apiKeyEnv} не найден`);
      const client = this._getClient();
      const startTime = Date.now();

      const response = await client.chat.completions.create({
        model: this.modelId,
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: question }
        ],
        max_tokens: maxTokens || 4096,
        ...this.defaultParams
      });

      return {
        model: this.name,
        provider: this.provider,
        icon: this.icon,
        answer: response.choices[0].message.content,
        tokens: response.usage?.total_tokens || 0,
        timeMs: Date.now() - startTime,
        success: true,
      };
    } catch (error) {
      return {
        model: this.name,
        provider: this.provider,
        icon: this.icon,
        answer: null,
        error: error.message,
        success: false,
      };
    }
  }
}

module.exports = UniversalAdapter;
