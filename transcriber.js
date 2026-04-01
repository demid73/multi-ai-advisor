const fs = require('fs');
const { Groq } = require('groq-sdk');
const OpenAI = require('openai');

class Transcriber {
  constructor() {
    this.groqClient = process.env.GROQ_API_KEY ? new Groq({ apiKey: process.env.GROQ_API_KEY }) : null;
    this.openAiClient = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;
  }

  /**
   * Транскрибирует аудиофайл
   * Отдает приоритет Groq (он молниеносный на Whisper), если нет — OpenAI.
   */
  async transcribe(filePath) {
    if (this.groqClient) {
      try {
        console.log('[Transcriber] Использую Groq Whisper-large-v3...');
        const transcription = await this.groqClient.audio.transcriptions.create({
          file: fs.createReadStream(filePath),
          model: 'whisper-large-v3',
          prompt: 'Это вопрос пользователя к ИИ, языки могут быть разные, но чаще всего русский. Расшифруй максимально точно.',
          response_format: 'json',
        });
        return transcription.text;
      } catch (e) {
        console.error('[Transcriber] Ошибка Groq:', e.message);
        // Fallback or re-throw
        if (!this.openAiClient) throw new Error('Groq transcription failed and OpenAI is not available.');
      }
    }

    if (this.openAiClient) {
      try {
        console.log('[Transcriber] Использую OpenAI Whisper-1...');
        const transcription = await this.openAiClient.audio.transcriptions.create({
          file: fs.createReadStream(filePath),
          model: 'whisper-1',
          prompt: 'Это вопрос пользователя к ИИ, языки могут быть разные, но чаще всего русский. Расшифруй максимально точно.',
        });
        return transcription.text;
      } catch (e) {
        console.error('[Transcriber] Ошибка OpenAI:', e.message);
        throw new Error('OpenAI transcription failed.');
      }
    }

    throw new Error('Нет доступных API для транскрипции. Проверьте GROQ_API_KEY или OPENAI_API_KEY.');
  }
}

module.exports = Transcriber;
