// DeepSeek adapter — использует OpenAI-совместимый API
const OpenAI = require('openai');

class DeepSeekAdapter {
  constructor() {
    this.name = 'DeepSeek Chat';
    this.provider = 'DeepSeek';
    this.icon = '🔷';
    this.color = '#0ea5e9';
    this.client = new OpenAI({
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: 'https://api.deepseek.com/v1',
    });
  }

  isAvailable() {
    return !!process.env.DEEPSEEK_API_KEY;
  }

  async ask(question) {
    try {
      const response = await this.client.chat.completions.create({
        model: 'deepseek-chat',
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

module.exports = DeepSeekAdapter;
