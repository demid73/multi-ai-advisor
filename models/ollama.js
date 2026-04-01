// Ollama adapter — локальные модели без цензуры (опционально)
// Требует установленного Ollama: https://ollama.ai

class OllamaAdapter {
  constructor() {
    this.name = 'Ollama (локальная)';
    this.provider = 'Ollama';
    this.icon = '🏠';
    this.baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
    this.model = process.env.OLLAMA_MODEL || 'llama3';
  }

  async isAvailable() {
    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, { signal: AbortSignal.timeout(2000) });
      if (!response.ok) return false;
      const data = await response.json();
      return data.models && data.models.length > 0;
    } catch {
      return false;
    }
  }

  async ask(question, systemPrompt) {
    const sys = systemPrompt || 'Ты — опытный эксперт. Дай точный, подробный и полезный ответ. Отвечай на том языке, на котором задан вопрос. Не цензурируй информацию.';

    try {
      const startTime = Date.now();
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: question }
          ],
          stream: false,
        }),
      });

      if (!response.ok) {
        throw new Error(`Ollama HTTP ${response.status}`);
      }

      const data = await response.json();

      return {
        model: `${this.model} (локальная)`,
        provider: this.provider,
        icon: this.icon,
        answer: data.message?.content || '',
        tokens: (data.eval_count || 0) + (data.prompt_eval_count || 0),
        timeMs: Date.now() - startTime,
        success: true,
      };
    } catch (error) {
      return {
        model: this.model,
        provider: this.provider,
        icon: this.icon,
        answer: null,
        error: error.message,
        success: false,
      };
    }
  }
}

module.exports = OllamaAdapter;
