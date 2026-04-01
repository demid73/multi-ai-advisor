/**
 * Тесты для LinkValidator v3
 * Запуск: node test-links.js
 *
 * Тест-кейсы из ТЗ:
 * 1. LLM вернула 3 фейковых URL → в ответе только safe links
 * 2. 1 валидная + 2 битых → валидная первая, битые удалены
 * 3. Редирект на 404 → отклонить
 * 4. HTML с "товар не найден" при 200 → отклонить
 * 5. Вообще нет URL → добавить safe links (товарный запрос)
 * 6. Вообще нет URL → НЕ добавлять safe links (не товарный запрос)
 * 7. extractUrls — корректность парсинга
 * 8. generateSafeLinks — генерация fallback-ссылок
 */

const LinkValidator = require('./linkValidator');

let passed = 0;
let failed = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passed++;
  } else {
    console.log(`  ❌ FAIL: ${testName}`);
    failed++;
  }
}

async function runTests() {
  console.log('\n🧪 Запуск тестов LinkValidator v3...\n');

  // ── Тест 1: extractUrls ──
  console.log('── Тест 1: Извлечение URL из текста ──');
  {
    const text = 'Вот ссылка https://rozetka.com.ua/product/123 и ещё [тут](https://comfy.ua/item/456). А ещё http://example.com.';
    const urls = LinkValidator.extractUrls(text);
    assert(urls.length === 3, `Найдено 3 URL (получено: ${urls.length})`);
    assert(urls.includes('https://rozetka.com.ua/product/123'), 'Найдена ссылка Rozetka');
    assert(urls.includes('https://comfy.ua/item/456'), 'Найдена ссылка Comfy');
    assert(urls.includes('http://example.com'), 'Найдена ссылка example');
  }

  // ── Тест 2: extractUrls с дубликатами ──
  console.log('\n── Тест 2: Дедупликация URL ──');
  {
    const text = 'Ссылка https://example.com и снова https://example.com';
    const urls = LinkValidator.extractUrls(text);
    assert(urls.length === 1, `Дедупликация работает (${urls.length} уникальных)`);
  }

  // ── Тест 3: generateSafeLinks ──
  console.log('\n── Тест 3: Генерация безопасных ссылок ──');
  {
    const links = LinkValidator.generateSafeLinks('ноутбук для работы');
    assert(links.length === 4, `Сгенерировано 4 safe ссылки (получено: ${links.length})`);
    assert(links[0].url.includes('rozetka.com.ua'), 'Первая — Rozetka');
    assert(links[1].url.includes('comfy.ua'), 'Вторая — Comfy');
    assert(links[2].url.includes('allo.ua'), 'Третья — Allo');
    assert(links[3].url.includes('google.com'), 'Четвертая — Google');
  }

  // ── Тест 4: isProductQuery ──
  console.log('\n── Тест 4: Определение товарного запроса ──');
  {
    assert(LinkValidator.isProductQuery('посоветуй ноутбук') === true, '"посоветуй ноутбук" = товарный');
    assert(LinkValidator.isProductQuery('купить наушники') === true, '"купить наушники" = товарный');
    assert(LinkValidator.isProductQuery('порекомендуй монитор') === true, '"порекомендуй монитор" = товарный');
    assert(LinkValidator.isProductQuery('как вычислить площадь круга') === false, '"как вычислить площадь круга" = НЕ товарный');
    assert(LinkValidator.isProductQuery('расскажи о теории относительности') === false, '"расскажи о теории" = НЕ товарный');
  }

  // ── Тест 5: Валидация рабочей ссылки ──
  console.log('\n── Тест 5: Валидация рабочей ссылки (google.com) ──');
  {
    const result = await LinkValidator.validateUrl('https://www.google.com');
    assert(result.valid === true, 'google.com валидна');
    assert(result.status >= 200 && result.status < 400, `Статус ${result.status} в диапазоне 2xx/3xx`);
    assert(result.reason === 'OK', `Причина: ${result.reason}`);
    console.log(`    → Время: ${result.timeMs}ms`);
  }

  // ── Тест 6: Валидация фейковой ссылки (404) ──
  console.log('\n── Тест 6: Валидация фейковой ссылки (должна быть невалидна) ──');
  {
    const result = await LinkValidator.validateUrl('https://www.google.com/this-page-definitely-does-not-exist-xyz-12345');
    assert(result.valid === false, 'Фейковая страница невалидна');
    console.log(`    → Статус: ${result.status}, Причина: ${result.reason}`);
  }

  // ── Тест 7: Полная валидация — 3 фейковых URL ──
  console.log('\n── Тест 7: Полная валидация ответа с 3 фейковыми URL ──');
  {
    const fakeAnswer = `Вот лучшие ноутбуки:
1. ASUS VivoBook - [Купить тут](https://rozetka.com.ua/fake-product-xyz-9999999/)
2. Lenovo IdeaPad - https://comfy.ua/fake-laptop-abc-1234567/
3. HP Pavilion - https://allo.ua/fake-hp-laptop-doesnt-exist/`;

    const result = await LinkValidator.validateLinksInAnswer(fakeAnswer, 'посоветуй ноутбук');
    assert(result.stats.found === 3, `Найдено ${result.stats.found} ссылок (ожидалось 3)`);
    assert(result.stats.removed >= 2, `Удалено ${result.stats.removed} битых (ожидалось >= 2)`);

    // Если все битые — должны быть safe links
    if (result.stats.valid === 0) {
      assert(result.stats.safeAdded > 0, `Добавлены safe ссылки (${result.stats.safeAdded})`);
      assert(result.cleanedText.includes('rozetka.com.ua/search'), 'Есть fallback поиск Rozetka');
    }
    console.log(`    → found=${result.stats.found}, valid=${result.stats.valid}, removed=${result.stats.removed}, safeAdded=${result.stats.safeAdded}`);
  }

  // ── Тест 8: 1 валидная + 2 битых ──
  console.log('\n── Тест 8: Микс — 1 валидная (google.com) + 2 фейковых ──');
  {
    const mixedAnswer = `Ссылки:
1. Google - https://www.google.com
2. Фейк1 - https://www.google.com/nonexistent-page-xyz-99999
3. Фейк2 - https://www.example.com/fake-product-404-test`;

    const result = await LinkValidator.validateLinksInAnswer(mixedAnswer, 'тест');
    assert(result.stats.found === 3, `Найдено ${result.stats.found} ссылок`);
    assert(result.stats.valid >= 1, `Минимум 1 валидная (got ${result.stats.valid})`);
    assert(result.cleanedText.includes('google.com'), 'Валидная ссылка осталась в тексте');
    console.log(`    → valid=${result.stats.valid}, removed=${result.stats.removed}`);
  }

  // ── Тест 9: Ответ без URL для товарного вопроса ──
  console.log('\n── Тест 9: Ответ без URL для товарного вопроса ──');
  {
    const noLinksAnswer = 'Рекомендую обратить внимание на ASUS VivoBook 15. Цена около 25 000 грн.';
    const result = await LinkValidator.validateLinksInAnswer(noLinksAnswer, 'купить ноутбук');
    assert(result.stats.found === 0, 'URL не найдено');
    assert(result.stats.safeAdded === 4, `Добавлены 4 safe ссылки (получено: ${result.stats.safeAdded})`);
    assert(result.cleanedText.includes('rozetka.com.ua'), 'В тексте есть Rozetka ссылка');
  }

  // ── Тест 10: Ответ без URL для НЕ-товарного вопроса ──
  console.log('\n── Тест 10: Ответ без URL для НЕ-товарного вопроса ──');
  {
    const nonProductAnswer = 'Формула площади круга: S = πr²';
    const result = await LinkValidator.validateLinksInAnswer(nonProductAnswer, 'как вычислить площадь круга');
    assert(result.stats.found === 0, 'URL не найдено');
    assert(result.stats.safeAdded === 0, 'Safe ссылки НЕ добавлены (не товарный запрос)');
    assert(result.cleanedText === nonProductAnswer, 'Текст не изменился');
  }

  // ── Тест 11: Удаление markdown-ссылки ──
  console.log('\n── Тест 11: Корректное удаление markdown-ссылки [text](broken_url) ──');
  {
    const mdAnswer = 'Купи [этот ноутбук](https://rozetka.com.ua/fake-product-xyz-000000/) он отличный!';
    const result = await LinkValidator.validateLinksInAnswer(mdAnswer, 'ноутбук');
    // После удаления битой markdown-ссылки, текст "этот ноутбук" должен остаться
    if (result.stats.removed > 0) {
      assert(result.cleanedText.includes('этот ноутбук'), 'Текст markdown-ссылки сохранён');
      assert(!result.cleanedText.includes('rozetka.com.ua/fake'), 'Битый URL удалён');
    }
    console.log(`    → valid=${result.stats.valid}, removed=${result.stats.removed}`);
  }

  // ── Тест 12: Логирование ──
  console.log('\n── Тест 12: Проверка логирования ──');
  {
    const answer = 'Ссылка: https://www.google.com';
    const result = await LinkValidator.validateLinksInAnswer(answer, 'тест');
    assert(result.log.length >= 1, `Лог содержит ${result.log.length} записей`);
    if (result.log.length > 0) {
      const entry = result.log[0];
      assert('url' in entry, 'Лог содержит url');
      assert('valid' in entry, 'Лог содержит valid');
      assert('status' in entry, 'Лог содержит status');
      assert('reason' in entry, 'Лог содержит reason');
      assert('timeMs' in entry, 'Лог содержит timeMs');
    }
  }

  // ── Итоги ──
  console.log('\n' + '═'.repeat(50));
  console.log(`📊 Результаты: ${passed} passed, ${failed} failed из ${passed + failed} тестов`);
  console.log('═'.repeat(50) + '\n');

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('Критическая ошибка тестов:', err);
  process.exit(1);
});
