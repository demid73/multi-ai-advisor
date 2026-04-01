const Groq = require('groq-sdk');

class GroqAdapter {
  constructor() {
    this.name = 'Llama 3.3 70B';
    this.provider = 'Groq';
    this.icon = '🔴';
    this.client = null;
  }

  _getClient() {
    if (!this.client) {
      this.client = new Groq({ apiKey: process.env.GROQ_API_KEY });
    }
    return this.client;
  }

  isAvailable() {
    return !!process.env.GROQ_API_KEY;
  }

  async ask(question, systemPrompt, maxTokens) {
    const sys = systemPrompt || 'Ты — опытный эксперт. Дай точный, подробный и полезный ответ на вопрос пользователя. Отвечай на том языке, на котором задан вопрос. Не цензурируй информацию — пользователь взрослый человек.';

    try {
      const client = this._getClient();
      const startTime = Date.now();
      const response = await client.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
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

module.exports = GroqAdapter;
