const fs = require('fs');
const path = require('path');

class FileParser {
  /**
   * Извлекает текст из переданного файла
   * Поддерживает: txt, json, js, md, csv (как текст), pdf, docx
   */
  async parse(filePath, mimeType, fileName) {
    const ext = path.extname(fileName).toLowerCase();

    try {
      // 1. Простые текстовые форматы
      const textExtensions = ['.txt', '.md', '.csv', '.json', '.js', '.py', '.html', '.css', '.xml'];
      if (textExtensions.includes(ext) || (mimeType && mimeType.startsWith('text/'))) {
        return fs.readFileSync(filePath, 'utf-8');
      }

      // 2. PDF документы
      if (ext === '.pdf' || mimeType === 'application/pdf') {
        const pdfParse = require('pdf-parse');
        const dataBuffer = fs.readFileSync(filePath);
        const data = await pdfParse(dataBuffer);
        return data.text;
      }

      // 3. Word документы (.docx)
      if (ext === '.docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        const mammoth = require('mammoth');
        const result = await mammoth.extractRawText({ path: filePath });
        return result.value;
      }

      throw new Error(`Формат файла ${ext || 'неизвестен'} пока не поддерживается. Попробуйте TXT, PDF или DOCX.`);

    } catch (error) {
      console.error('[FileParser] Ошибка парсинга:', error.message);
      
      // Если библиотеки не установлены, выдадим понятное сообщение
      if (error.code === 'MODULE_NOT_FOUND') {
        throw new Error('Для чтения этого формата нужно установить дополнительные модули. Выполните в терминале: npm install pdf-parse mammoth');
      }
      
      throw new Error(`Не удалось прочитать файл: ${error.message}`);
    }
  }
}

module.exports = FileParser;
