require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const fs = require('fs');
const path = require('path');

// ── Импорты моделей ──
const OpenAIAdapter = require('./models/openai');
const GeminiAdapter = require('./models/google');
const ClaudeAdapter = require('./models/anthropic');
const GrokAdapter = require('./models/xai');
const DeepSeekAdapter = require('./models/deepseek');
const GroqAdapter = require('./models/groq');
const OpenRouterAdapter = require('./models/openrouter');
const OllamaAdapter = require('./models/ollama');

// ── Вспомогательные модули ──
const Transcriber = require('./transcriber');
const FileParser = require('./fileParser');
const LinkValidator = require('./linkValidator');

const SessionMemory = require('./sessionMemory');
const sessionMemory = new SessionMemory();

// ── Новая Бюро-Архитектура ──
const Bureau = require('./bureau');

// Инициализация адаптеров (в порядке приоритета - бесплатные/рабочие идут первыми)
const adapters = [];
if (process.env.GROQ_API_KEY) adapters.push(new GroqAdapter(process.env.GROQ_API_KEY));
if (process.env.OPENROUTER_API_KEY) adapters.push(new OpenRouterAdapter(process.env.OPENROUTER_API_KEY));
if (process.env.OPENAI_API_KEY) adapters.push(new OpenAIAdapter(process.env.OPENAI_API_KEY));
if (process.env.GOOGLE_API_KEY) adapters.push(new GeminiAdapter(process.env.GOOGLE_API_KEY));
if (process.env.ANTHROPIC_API_KEY) adapters.push(new ClaudeAdapter(process.env.ANTHROPIC_API_KEY));
if (process.env.XAI_API_KEY) adapters.push(new GrokAdapter(process.env.XAI_API_KEY));
if (process.env.DEEPSEEK_API_KEY) adapters.push(new DeepSeekAdapter(process.env.DEEPSEEK_API_KEY));

// Локальные модели если есть
const customModelsPath = path.join(__dirname, 'custom-models.json');
if (fs.existsSync(customModelsPath)) {
  try {
    const customConfig = JSON.parse(fs.readFileSync(customModelsPath, 'utf8'));
    if (customConfig.ollama && customConfig.ollama.enabled) {
      adapters.push(new OllamaAdapter(customConfig.ollama.url, customConfig.ollama.defaultModel));
    }
  } catch (e) {
    console.error('Ошибка загрузки custom-models.json:', e);
  }
}

// ── Инициализация Системы (Бюро Советов) ──
const bureau = new Bureau(adapters);

const botParams = { polling: true };
const bot = new TelegramBot(process.env.TELEGRAM_BOT_TOKEN, botParams);

// Инициализация сервисов для файлов и аудио
const transcriber = new Transcriber();
const fileParser = new FileParser();
const downloadDir = path.join(__dirname, 'downloads');
if (!fs.existsSync(downloadDir)) fs.mkdirSync(downloadDir);

// Функция для разбивки длинных сообщений
async function sendLongMessage(chatId, text, options) {
  const MAX_LEN = 4096;
  if (text.length <= MAX_LEN) {
    await bot.sendMessage(chatId, text, options);
    return;
  }
  let index = 0;
  while (index < text.length) {
    const chunk = text.slice(index, index + MAX_LEN);
    const isLastChunk = (index + MAX_LEN) >= text.length;
    
    // Only attach the inline keyboard to the last chunk
    const chunkOptions = isLastChunk ? options : { parse_mode: options.parse_mode };
    await bot.sendMessage(chatId, chunk, chunkOptions);
    index += MAX_LEN;
  }
}

async function processQuestion(chatId, query, processingMsgId) {
  const originalMessageId = processingMsgId;

  try {
    await bot.editMessageText('🧠 *Бюро: Распределение ролей и параллельное обсуждение...*', { 
      chat_id: chatId, 
      message_id: originalMessageId, 
      parse_mode: 'Markdown' 
    });

    const historyContext = sessionMemory.formatHistoryForPrompt(chatId);
    const result = await bureau.consult(query, historyContext);
    
    // Сохраняем диалог в память
    sessionMemory.addUserMessage(chatId, query);
    sessionMemory.addBotMessage(chatId, result.finalAnswer);
    
    // Проверка ссылок на безопасность / существование (как было раньше)
    const { cleanedText, stats } = await LinkValidator.validateLinksInAnswer(result.finalAnswer, query);
    
    let finalReport = cleanedText;
    if (stats.found > 0 || stats.safeAdded > 0) {
       finalReport += `\n\n🔗 *Ссылки:* проверено ${stats.found}, удалено фейковых ${stats.removed}`;
    }

    const keyboardOptions = {
       parse_mode: 'Markdown',
       reply_markup: {
           inline_keyboard: [
               [{ text: '✅ Проблема решена (очистить историю)', callback_data: 'clear_memory' }]
           ]
       }
    };

    await sendLongMessage(chatId, finalReport, keyboardOptions);

    // Убираем системное сообщение
    bot.deleteMessage(chatId, originalMessageId).catch(() => {});
    
  } catch (error) {
    console.error('Ошибка в процессе Бюро:', error);
    await bot.sendMessage(chatId, "⚠️ *В Бюро произошел диспут без консенсуса (сбой):* " + error.message, { parse_mode: 'Markdown' });
  }
}

bot.onText(/^\/(start|help|clear)/, async (msg, match) => {
  const cmd = match[1];
  
  if (cmd === 'clear') {
    sessionMemory.clear(msg.chat.id);
    return bot.sendMessage(msg.chat.id, "🧹 *Память сессии очищена.* Бот забыл контекст предыдущей беседы.", { parse_mode: 'Markdown' });
  }

  const text = `Привет! Я твое персональное *Бюро Советов* (Board of Advisors).\n\n` +
               `Задай мне любой вопрос или опиши проблему. Несколько ИИ-экспертов разных профилей (Стратег, Критик, Творец, Прагматик) параллельно проанализируют твою ситуацию, а Председатель выдаст единый, выверенный ответ (экономя токены и время).\n\n` +
               `Также ты можешь отправлять голосовые сообщения и документы (PDF, DOCX).`;
  await bot.sendMessage(msg.chat.id, text, { parse_mode: 'Markdown' });
});

bot.on('message', async (msg) => {
  if (msg.text && msg.text.startsWith('/')) return; // handled by onText
  
  let query = msg.text;

  try {
    if (msg.voice) {
       const status = await bot.sendMessage(msg.chat.id, "🎧 Скачиваю голосовое сообщение...");
       const filePath = await bot.downloadFile(msg.voice.file_id, downloadDir);
       await bot.editMessageText("🎙 Транскрибирую аудио...", { chat_id: msg.chat.id, message_id: status.message_id });
       query = await transcriber.transcribe(filePath);
       fs.unlinkSync(filePath); // Cleanup
       await bot.deleteMessage(msg.chat.id, status.message_id).catch(()=>{});
    } else if (msg.document) {
       const status = await bot.sendMessage(msg.chat.id, "📄 Скачиваю документ...");
       const filePath = await bot.downloadFile(msg.document.file_id, downloadDir);
       await bot.editMessageText("🔍 Анализирую документ...", { chat_id: msg.chat.id, message_id: status.message_id });
       query = await fileParser.parse(filePath, msg.document.mime_type, msg.document.file_name);
       fs.unlinkSync(filePath); // Cleanup
       if (msg.caption) query = msg.caption + "\n\nДокумент:\n" + query;
       await bot.deleteMessage(msg.chat.id, status.message_id).catch(()=>{});
    }
  } catch(e) {
     return bot.sendMessage(msg.chat.id, "❌ Ошибка обработки файла: " + e.message);
  }

  if (!query) return; // ignore images without text, stickers, etc

  const statusMsg = await bot.sendMessage(msg.chat.id, "Собираю Бюро (анализируем)...");
  await processQuestion(msg.chat.id, query, statusMsg.message_id);
});

bot.on('callback_query', async (query) => {
  if (query.data === 'clear_memory') {
    const chatId = query.message.chat.id;
    // Удаляем клавиатуру у сообщения
    bot.editMessageReplyMarkup({ inline_keyboard: [] }, {
      chat_id: chatId,
      message_id: query.message.message_id
    }).catch(() => {});

    sessionMemory.clear(chatId);
    bot.sendMessage(chatId, "🧹 *Супер! Я забыл прошлый разговор, чтобы сэкономить токены. Жду новых задач с чистого листа.*", { parse_mode: 'Markdown' });
    bot.answerCallbackQuery(query.id).catch(() => {});
  }
});

console.log('[Система Запущена] Бюро Советов (Board of Advisors) открыто для консультаций.');
