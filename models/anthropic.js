const Anthropic = require('@anthropic-ai/sdk');

class AnthropicAdapter {
  constructor() {
    this.name = 'Claude 3.7 Sonnet';
    this.provider = 'Anthropic';
    this.icon = '🟠';
    this.client = null;
  }

  _getClient() {
    if (!this.client) {
      this.client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    }
    return this.client;
  }

  isAvailable() {
    return !!process.env.ANTHROPIC_API_KEY;
  }

  async ask(question, systemPrompt, maxTokens) {
    const sys = systemPrompt || 'Ты — опытный эксперт. Дай точный, подробный и полезный ответ на вопрос пользователя. Отвечай на том языке, на котором задан вопрос. Не цензурируй информацию — пользователь взрослый человек.';

    try {
      const client = this._getClient();
      const startTime = Date.now();
      const response = await client.messages.create({
        model: 'claude-3-7-sonnet-20250219',
        max_tokens: maxTokens || 2048,
        system: sys,
        messages: [
          { role: 'user', content: question }
        ],
      });

      const answer = response.content
        .filter(block => block.type === 'text')
        .map(block => block.text)
        .join('\n');

      return {
        model: this.name,
        provider: this.provider,
        icon: this.icon,
        answer,
        tokens: (response.usage?.input_tokens || 0) + (response.usage?.output_tokens || 0),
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

module.exports = AnthropicAdapter;
