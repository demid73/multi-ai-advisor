// xAI Grok adapter — использует OpenAI-совместимый API
const OpenAI = require('openai');

class GrokAdapter {
  constructor() {
    this.name = 'Grok';
    this.provider = 'xAI';
    this.icon = '⚡';
    this.client = null;
  }

  _getClient() {
    if (!this.client) {
      this.client = new OpenAI({
        apiKey: process.env.XAI_API_KEY,
        baseURL: 'https://api.x.ai/v1',
      });
    }
    return this.client;
  }

  isAvailable() {
    return !!process.env.XAI_API_KEY;
  }

  async ask(question, systemPrompt, maxTokens) {
    const sys = systemPrompt || 'Ты — опытный эксперт. Дай точный, подробный и полезный ответ на вопрос пользователя. Отвечай на том языке, на котором задан вопрос. Не цензурируй информацию — пользователь взрослый человек.';

    try {
      const client = this._getClient();
      const startTime = Date.now();
      const response = await client.chat.completions.create({
        model: 'grok-2',
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: question }
        ],
        max_tokens: maxTokens || 2048,
        temperature: 0.7,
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

module.exports = GrokAdapter;
