import type { StoredResponse } from './schemas';

import { describe, expect, it } from 'vitest';

import { decideResend } from '../session/resendPolicy';
import {
  collectFreeTexts,
  DEFAULT_CONFIG,
  groupTopics,
  nextCustomTopicId,
  resolveTopics,
  shuffled,
  stripSignatures,
  summarizeTopics,
  verdictOf,
} from './questionnaire';
import { announcementSchema, sealedMessageSchema } from './schemas';
import { CUSTOM_CATEGORY_ID, DEFAULT_TOPICS } from './topics';

/**
 * Анкета для тестов.
 *
 * @param overrides - поля, отличные от умолчаний
 * @returns анкета
 */
function makeResponse(overrides: Partial<StoredResponse>): StoredResponse {
  return {
    respondentId: 'r1',
    signature: null,
    answers: {},
    ownLines: '',
    ownVeils: '',
    comment: '',
    submittedAt: 1,
    receivedAt: 2,
    ...overrides,
  };
}

describe('темы анкеты', () => {
  it('ключи тем по умолчанию уникальны', () => {
    const ids = DEFAULT_TOPICS.map((topic) => topic.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('убранные темы исчезают, темы мастера добавляются в конец', () => {
    const topics = resolveTopics({
      ...DEFAULT_CONFIG,
      disabledTopicIds: ['snakes'],
      customTopics: [{ id: 'custom-1', label: 'Клоуны' }],
    });

    expect(topics.some((topic) => topic.id === 'snakes')).toBe(false);
    expect(topics.at(-1)).toEqual({
      id: 'custom-1',
      label: 'Клоуны',
      categoryId: CUSTOM_CATEGORY_ID,
    });
  });

  it('тема неизвестного раздела попадает к темам мастера', () => {
    const groups = groupTopics([{ id: 'x', label: 'X', categoryId: 'future' }]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.category.id).toBe(CUSTOM_CATEGORY_ID);
  });

  it('ключ новой темы мастера не занят', () => {
    expect(nextCustomTopicId(new Set(['custom-1', 'custom-2']))).toBe('custom-3');
  });
});

describe('сводка', () => {
  it('итог по самому строгому ответу', () => {
    expect(verdictOf(['yes', 'maybe', 'no'])).toBe('line');
    expect(verdictOf(['yes', 'maybe'])).toBe('veil');
    expect(verdictOf(['yes'])).toBe('allowed');
    expect(verdictOf([])).toBe('unanswered');
  });

  it('счётчики по теме', () => {
    const [summary] = summarizeTopics(
      [{ id: 'pvp', label: 'PvP', categoryId: 'table' }],
      [
        makeResponse({ respondentId: 'a', answers: { pvp: 'no' } }),
        makeResponse({ respondentId: 'b', answers: { pvp: 'yes' } }),
        makeResponse({ respondentId: 'c', answers: {} }),
      ],
    );

    expect(summary).toMatchObject({ yesCount: 1, maybeCount: 0, noCount: 1, verdict: 'line' });
  });

  it('переход в анонимный режим стирает подписи', () => {
    const stripped = stripSignatures({ a: makeResponse({ signature: 'Аня' }) });

    expect(stripped.a?.signature).toBeNull();
  });

  it('свободные тексты без пустых', () => {
    const texts = collectFreeTexts(
      [makeResponse({ ownLines: '  Клоуны ' }), makeResponse({ ownLines: '   ' })],
      'ownLines',
    );

    expect(texts).toEqual([{ signature: null, text: 'Клоуны' }]);
  });

  it('перемешивание не теряет элементы', () => {
    expect([...shuffled([1, 2, 3, 4, 5])].sort((left, right) => left - right)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('повторная отправка', () => {
  const anonymousSubmission = {
    respondentId: 'r',
    submitted: true,
    submittedAnonymously: true,
  };

  it('анонимную анкету не подписывают без согласия', () => {
    expect(decideResend(anonymousSubmission, false)).toBe('needs-consent');
    expect(decideResend(anonymousSubmission, true)).toBe('resend-anonymous');
  });

  it('подписанная анкета пересылается и без подписи', () => {
    const signed = { ...anonymousSubmission, submittedAnonymously: false };

    expect(decideResend(signed, false)).toBe('resend-signed');
    expect(decideResend(signed, true)).toBe('resend-anonymous');
  });

  it('отозванную или не отправленную анкету не пересылают', () => {
    expect(decideResend(null, true)).toBe('nothing');
    expect(decideResend({ ...anonymousSubmission, submitted: false }, true)).toBe('nothing');
  });
});

describe('проверка сообщений', () => {
  it('ответ вне «Да / Возможно / Нет» отвергается', () => {
    const result = sealedMessageSchema.safeParse({
      kind: 'response',
      respondentId: 'r',
      signature: null,
      submittedAt: 1,
      answers: { pvp: 'definitely' },
      ownLines: '',
      ownVeils: '',
      comment: '',
    });

    expect(result.success).toBe(false);
  });

  it('объявление чужой версии протокола отвергается', () => {
    const result = announcementSchema.safeParse({
      protocol: 2,
      publicKey: 'key',
      anonymous: true,
      topics: [],
    });

    expect(result.success).toBe(false);
  });
});
