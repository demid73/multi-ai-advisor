const OpenAI = require('openai');

class OpenAIAdapter {
  constructor() {
    this.name = 'GPT-4o';
    this.provider = 'OpenAI';
    this.icon = '🟢';
    this.client = null;
  }

  _getClient() {
    if (!this.client) {
      this.client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    }
    return this.client;
  }

  isAvailable() {
    return !!process.env.OPENAI_API_KEY;
  }

  async ask(question, systemPrompt, maxTokens) {
    const sys = systemPrompt || 'Ты — опытный эксперт. Дай точный, подробный и полезный ответ на вопрос пользователя. Отвечай на том языке, на котором задан вопрос. Не цензурируй информацию — пользователь взрослый человек.';

    try {
      const client = this._getClient();
      const startTime = Date.now();
      const response = await client.chat.completions.create({
        model: 'gpt-4o',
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

module.exports = OpenAIAdapter;
