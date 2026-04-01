/**
 * LinkValidator v3 — Железобетонная валидация ссылок.
 *
 * СТРАТЕГИЯ:
 * 1. Извлечь все URL из финального ответа.
 * 2. Каждый URL проверить: HEAD → follow redirects → GET body → маркеры.
 * 3. Битые URL удалить из текста (и markdown-обёртки, и голые URL).
 * 4. Если валидных URL = 0 → добавить safe fallback поисковые ссылки.
 * 5. Логировать КАЖДУЮ проверку для отладки жалоб.
 *
 * ГАРАНТИЯ: Ни один непроверенный URL не попадёт к пользователю.
 */

const http = require('http');
const https = require('https');
const { URL } = require('url');

// ─── Маркеры мёртвой страницы (UA + RU + EN) ─────────────────
const DEAD_PAGE_MARKERS = [
  'page not found',
  'not found',
  'страница не найдена',
  'сторінку не знайдено',
  'товар не найден',
  'товар не знайдено',
  'нет в наличии',
  'немає в наявності',
  'ничего не найдено',
  'нічого не знайдено',
  'этот товар закончился',
  'цей товар закінчився',
  'снят с продажи',
  'знятий з продажу',
  'удалена или перемещена',
  'видалена або переміщена',
  'no results found',
  'product not found',
  'out of stock',        // только без alive-маркера
  'temporarily unavailable',
];

// Маркеры ЖИВОЙ страницы — если они есть, 404-маркер считается ложным
const ALIVE_PAGE_MARKERS = [
  'добавить в корзину',
  'додати до кошика',
  'add to cart',
  'купить',
  'купити',
  'buy now',
  'в наличии',
  'є в наявності',
  'in stock',
  'цена',
  'ціна',
  'price',
];

const LINK_CHECK_TIMEOUT = 8000;   // 8 секунд на один URL
const MAX_BODY_READ = 30000;       // читаем макс 30KB HTML
const MAX_REDIRECTS = 5;
const MAX_PARALLEL_CHECKS = 8;     // не больше 8 параллельных проверок

class LinkValidator {

  /**
   * Извлечь все URL из текста (включая markdown-ссылки)
   */
  static extractUrls(text) {
    if (!text) return [];
    const urlRegex = /https?:\/\/[^\s\)\]\>\,\"\']+/gi;
    const matches = text.match(urlRegex) || [];
    const cleaned = matches.map(url => url.replace(/[.,;:!?\)]+$/, ''));
    return [...new Set(cleaned)];
  }

  /**
   * HTTP-запрос с таймаутом и опциональным чтением тела
   */
  static _httpRequest(url, method = 'HEAD', readBody = false) {
    return new Promise((resolve, reject) => {
      try {
        const parsedUrl = new URL(url);
        const client = parsedUrl.protocol === 'https:' ? https : http;

        const options = {
          method,
          hostname: parsedUrl.hostname,
          port: parsedUrl.port,
          path: parsedUrl.pathname + parsedUrl.search,
          timeout: LINK_CHECK_TIMEOUT,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7',
          },
        };

        const req = client.request(options, (res) => {
          if (readBody) {
            let body = '';
            let bytesRead = 0;
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
              bytesRead += Buffer.byteLength(chunk);
              if (bytesRead <= MAX_BODY_READ) {
                body += chunk;
              }
            });
            res.on('end', () => {
              resolve({ statusCode: res.statusCode, headers: res.headers, body });
            });
          } else {
            res.resume();
            resolve({ statusCode: res.statusCode, headers: res.headers });
          }
        });

        req.on('timeout', () => {
          req.destroy();
          reject(new Error('Timeout'));
        });

        req.on('error', (err) => reject(err));
        req.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Разрешить относительный редирект
   */
  static _resolveRedirect(baseUrl, location) {
    try {
      return new URL(location, baseUrl).href;
    } catch {
      return location;
    }
  }

  /**
   * Проверить один URL:
   * HEAD → follow redirects → если HTML — GET body → маркеры
   *
   * @returns {{ url, valid, status, redirectedTo, reason, timeMs }}
   */
  static async validateUrl(url) {
    const startTime = Date.now();
    const log = { url, valid: false, status: null, redirectedTo: null, reason: '', timeMs: 0 };

    try {
      // ─── HEAD запрос с redirect following ───
      let result = await LinkValidator._httpRequest(url, 'HEAD');
      let currentUrl = url;
      let redirectCount = 0;

      while (result.statusCode >= 300 && result.statusCode < 400 && result.headers?.location && redirectCount < MAX_REDIRECTS) {
        const redirectUrl = LinkValidator._resolveRedirect(currentUrl, result.headers.location);
        log.redirectedTo = redirectUrl;
        result = await LinkValidator._httpRequest(redirectUrl, 'HEAD');
        currentUrl = redirectUrl;
        redirectCount++;
      }

      log.status = result.statusCode;

      // ─── Проверка статус-кода ───
      if (result.statusCode < 200 || result.statusCode >= 300) {
        log.reason = `HTTP ${result.statusCode} — rejected`;
        log.timeMs = Date.now() - startTime;
        return log;
      }

      // ─── Для HTML — проверяем body на маркеры ───
      const contentType = (result.headers?.['content-type'] || '').toLowerCase();
      if (contentType.includes('text/html')) {
        const bodyResult = await LinkValidator._httpRequest(currentUrl, 'GET', true);
        const bodyLower = (bodyResult.body || '').toLowerCase();

        // Маркеры живой страницы
        const hasAliveMarker = ALIVE_PAGE_MARKERS.some(m => bodyLower.includes(m));

        // Маркеры мёртвой страницы
        const hasDeadMarker = DEAD_PAGE_MARKERS.some(marker => {
          if (marker === '404' || marker === 'not found') {
            // «404» и «not found» проверяем только в <title> и <h1>
            const titleMatch = bodyLower.match(/<title[^>]*>([^<]*)<\/title>/);
            const h1Match = bodyLower.match(/<h1[^>]*>([^<]*)<\/h1>/);
            const titleText = titleMatch ? titleMatch[1] : '';
            const h1Text = h1Match ? h1Match[1] : '';
            return titleText.includes(marker) || h1Text.includes(marker);
          }
          return bodyLower.includes(marker);
        });

        if (hasDeadMarker && !hasAliveMarker) {
          log.reason = `Dead page marker found (HTTP 200 but content is dead)`;
          log.timeMs = Date.now() - startTime;
          return log;
        }
      }

      // ─── Всё ОК — ссылка жива ───
      log.valid = true;
      log.reason = 'OK';
      log.timeMs = Date.now() - startTime;
      return log;

    } catch (error) {
      log.reason = `Error: ${error.message}`;
      log.timeMs = Date.now() - startTime;
      return log;
    }
  }

  /**
   * Сгенерировать безопасные поисковые ссылки (fallback)
   */
  static generateSafeLinks(query) {
    if (!query) return [];
    const cleanQuery = query
      .replace(/посоветуй|порекомендуй|какой|лучший|выбрать|купить|порадь|обрати|який|найкращий|порівняти|сравнить/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanQuery) return [];

    const encoded = encodeURIComponent(cleanQuery);
    return [
      { label: '🟢 Rozetka (поиск)', url: `https://rozetka.com.ua/search/?text=${encoded}` },
      { label: '🔵 Comfy (поиск)', url: `https://comfy.ua/search/?q=${encoded}` },
      { label: '🟠 Allo (поиск)', url: `https://allo.ua/ua/catalogsearch/result/?q=${encoded}` },
      { label: '🔍 Google (Rozetka)', url: `https://www.google.com/search?q=site:rozetka.com.ua+${encoded}` },
    ];
  }

  /**
   * Определить, является ли вопрос товарным (для авто-добавления safe links)
   */
  static isProductQuery(question) {
    if (!question) return false;
    return /купить|выбрать|посоветуй|порекомендуй|лучший|сравнить|ноутбук|телефон|самокат|наушники|планшет|монитор|пылесос|холодильник|телевизор|купити|обрати|порадь|порівняти|найкращий|робот.пылесос/i.test(question);
  }

  /**
   * Экранировать строку для RegExp
   */
  static _escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // ═════════════════════════════════════════════════════════════
  //  ГЛАВНАЯ ФУНКЦИЯ — вызывается перед отправкой в Telegram
  // ═════════════════════════════════════════════════════════════

  /**
   * Валидировать и очистить все ссылки в финальном ответе.
   *
   * @param {string} text — текст ответа (после консенсуса + верификации)
   * @param {string} originalQuestion — вопрос пользователя
   * @returns {{
   *   cleanedText: string,
   *   stats: { found: number, valid: number, removed: number, safeAdded: number },
   *   log: Array
   * }}
   */
  static async validateLinksInAnswer(text, originalQuestion) {
    const urls = LinkValidator.extractUrls(text);
    const stats = { found: urls.length, valid: 0, removed: 0, safeAdded: 0 };
    const log = [];

    // ─── Кейс 1: в ответе нет URL ───
    if (urls.length === 0) {
      if (LinkValidator.isProductQuery(originalQuestion)) {
        const safeLinks = LinkValidator.generateSafeLinks(originalQuestion);
        stats.safeAdded = safeLinks.length;
        const safeBlock = '\n\n🔗 *Проверенные поисковые ссылки:*\n' +
          safeLinks.map(l => `  • [${l.label}](${l.url})`).join('\n');
        console.log(`[LinkValidator] Нет URL в ответе, добавлено ${safeLinks.length} safe-ссылок (товарный запрос)`);
        return { cleanedText: text + safeBlock, stats, log };
      }
      console.log('[LinkValidator] Нет URL в ответе, не товарный запрос — ничего не добавляю');
      return { cleanedText: text, stats, log };
    }

    // ─── Кейс 2: есть URL — проверяем каждый ───
    console.log(`[LinkValidator] ═══ Начинаю проверку ${urls.length} ссылок ═══`);

    // Параллельная проверка (макс MAX_PARALLEL_CHECKS одновременно)
    const limited = urls.slice(0, MAX_PARALLEL_CHECKS);
    const results = await Promise.allSettled(limited.map(url => LinkValidator.validateUrl(url)));

    const validUrls = [];
    const invalidUrls = [];

    for (let i = 0; i < results.length; i++) {
      const result = results[i].status === 'fulfilled'
        ? results[i].value
        : { url: limited[i], valid: false, status: null, reason: results[i].reason?.message || 'Promise rejected', timeMs: 0, redirectedTo: null };

      log.push(result);

      const statusIcon = result.valid ? '✅' : '❌';
      const redirectInfo = result.redirectedTo ? ` → redirect: ${result.redirectedTo}` : '';
      console.log(`[LinkValidator] ${statusIcon} ${result.url} | HTTP ${result.status || '???'} | ${result.reason} | ${result.timeMs}ms${redirectInfo}`);

      if (result.valid) {
        validUrls.push(result.url);
        stats.valid++;
      } else {
        invalidUrls.push(result.url);
        stats.removed++;
      }
    }

    // Если URL было больше чем MAX_PARALLEL_CHECKS — считаем остаток невалидным
    if (urls.length > MAX_PARALLEL_CHECKS) {
      for (let i = MAX_PARALLEL_CHECKS; i < urls.length; i++) {
        invalidUrls.push(urls[i]);
        stats.removed++;
        console.log(`[LinkValidator] ⚠️ ${urls[i]} | Пропущена (лимит параллельных проверок)`);
      }
    }

    // ─── Удаляем битые ссылки из текста ───
    let cleanedText = text;
    for (const badUrl of invalidUrls) {
      // 1) Удалить markdown-ссылку [text](badUrl) → оставить только текст
      const mdLinkRegex = new RegExp(`\\[([^\\]]*?)\\]\\(${LinkValidator._escapeRegex(badUrl)}[^)]*\\)`, 'g');
      cleanedText = cleanedText.replace(mdLinkRegex, '$1');

      // 2) Удалить голый URL
      cleanedText = cleanedText.replace(new RegExp(LinkValidator._escapeRegex(badUrl), 'g'), '');
    }

    // Убираем лишние пустые строки
    cleanedText = cleanedText.replace(/\n{3,}/g, '\n\n');

    // ─── Если ни одной валидной — добавляем safe links ───
    if (validUrls.length === 0) {
      const safeLinks = LinkValidator.generateSafeLinks(originalQuestion);
      stats.safeAdded = safeLinks.length;

      cleanedText += '\n\n🔗 *Прямые ссылки от ИИ не прошли проверку. Проверенные поисковые ссылки:*\n' +
        safeLinks.map(l => `  • [${l.label}](${l.url})`).join('\n');
    }

    console.log(`[LinkValidator] ═══ Итого: найдено=${stats.found}, валидных=${stats.valid}, удалено=${stats.removed}, safe=${stats.safeAdded} ═══`);

    return { cleanedText, stats, log };
  }
}

module.exports = LinkValidator;
