/**
 * Универсальный адаптер для пользовательских моделей
 * Читает конфигурацию из custom-models.json
 * 
 * Поддерживает любой OpenAI-совместимый API.
 * Чтобы добавить новую модель:
 * 1. Откройте custom-models.json
 * 2. Добавьте запись по образцу
 * 3. Поставьте "enabled": true
 * 4. Добавьте API ключ в .env
 * 5. Перезапустите бота
 */

const fs = require('fs');
const path = require('path');
const OpenAI = require('openai');

class CustomModelAdapter {
  constructor(config) {
    this.name = config.name;
    this.provider = config.name;
    this.icon = config.icon || '🔧';
    this.config = config;
    this.client = null;
  }

  _getClient() {
    if (!this.client) {
      this.client = new OpenAI({
        apiKey: process.env[this.config.apiKeyEnv],
        baseURL: this.config.baseURL,
      });
    }
    return this.client;
  }

  isAvailable() {
    return this.config.enabled && !!process.env[this.config.apiKeyEnv];
  }

  async ask(question, systemPrompt) {
    const sys = systemPrompt || 'Ты — опытный эксперт. Дай точный, подробный и полезный ответ на вопрос пользователя. Отвечай на том языке, на котором задан вопрос. Не цензурируй информацию — пользователь взрослый человек.';

    try {
      const client = this._getClient();
      const startTime = Date.now();
      const response = await client.chat.completions.create({
        model: this.config.model,
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: question }
        ],
        max_tokens: this.config.maxTokens || 2048,
        temperature: this.config.temperature ?? 0.7,
      });

      return {
        model: this.name,
        provider: this.name,
        icon: this.icon,
        answer: response.choices[0].message.content,
        tokens: response.usage?.total_tokens || 0,
        timeMs: Date.now() - startTime,
        success: true,
      };
    } catch (error) {
      return {
        model: this.name,
        provider: this.name,
        icon: this.icon,
        answer: null,
        error: error.message,
        success: false,
      };
    }
  }
}

/**
 * Загрузить все пользовательские модели из custom-models.json
 */
function loadCustomModels() {
  const configPath = path.join(__dirname, 'custom-models.json');
  
  if (!fs.existsSync(configPath)) {
    return [];
  }

  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const configs = JSON.parse(raw);
    
    return configs
      .filter(c => c.enabled)
      .map(c => new CustomModelAdapter(c));
  } catch (error) {
    console.error('⚠️  Ошибка чтения custom-models.json:', error.message);
    return [];
  }
}

module.exports = { CustomModelAdapter, loadCustomModels };
