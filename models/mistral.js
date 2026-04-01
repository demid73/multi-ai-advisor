// Mistral adapter — использует их OpenAI-совместимый API
const OpenAI = require('openai');

class MistralAdapter {
  constructor() {
    this.name = 'Mistral Large';
    this.provider = 'Mistral';
    this.icon = '🟣';
    this.color = '#7c3aed';
    this.client = new OpenAI({
      apiKey: process.env.MISTRAL_API_KEY,
      baseURL: 'https://api.mistral.ai/v1',
    });
  }

  isAvailable() {
    return !!process.env.MISTRAL_API_KEY;
  }

  async ask(question) {
    try {
      const response = await this.client.chat.completions.create({
        model: 'mistral-large-latest',
        messages: [
          {
            role: 'system',
            content: 'Ты — опытный эксперт. Дай точный, подробный и полезный ответ на вопрос пользователя. Отвечай на том языке, на котором задан вопрос.'
          },
          { role: 'user', content: question }
        ],
        max_tokens: 2048,
        temperature: 0.7,
      });

      return {
        model: this.name,
        provider: this.provider,
        icon: this.icon,
        color: this.color,
        answer: response.choices[0].message.content,
        tokens: response.usage?.total_tokens || 0,
        success: true,
      };
    } catch (error) {
      return {
        model: this.name,
        provider: this.provider,
        icon: this.icon,
        color: this.color,
        answer: null,
        error: error.message,
        success: false,
      };
    }
  }
}

module.exports = MistralAdapter;
