class SessionMemory {
  constructor() {
    this.sessions = {};
  }

  // Get conversation history for a specific chat
  getHistory(chatId) {
    if (!this.sessions[chatId]) {
      this.sessions[chatId] = [];
    }
    return this.sessions[chatId];
  }

  // Add a user question to the history
  addUserMessage(chatId, text) {
    const history = this.getHistory(chatId);
    history.push({ role: 'user', content: text });
    // Keep only the last 10 messages (5 turns) to prevent token explosion
    if (history.length > 10) {
      history.shift();
    }
  }

  // Add the bot's (Chairman's) answer to the history
  addBotMessage(chatId, text) {
    const history = this.getHistory(chatId);
    history.push({ role: 'bot', content: text });
    if (history.length > 10) {
      history.shift();
    }
  }

  // Clear memory for a chat when the problem is solved
  clear(chatId) {
    delete this.sessions[chatId];
  }

  // Formats history into a single string to feed to the Bureau
  formatHistoryForPrompt(chatId) {
    const history = this.getHistory(chatId);
    if (history.length === 0) return "";
    
    let formatted = "=== ИСТОРИЯ ПРОШЛЫХ СООБЩЕНИЙ ===\n";
    history.forEach(msg => {
      const actor = msg.role === 'user' ? 'Пользователь' : 'Председатель (Бот)';
      formatted += `${actor}: ${msg.content}\n\n`;
    });
    formatted += "=================================\n\n";
    return formatted;
  }
}

module.exports = SessionMemory;
