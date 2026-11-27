/**
 * Логика анкеты без побочных эффектов: темы, сводка, смена режима.
 *
 * @module model/questionnaire
 */

import type {
  AnswerValue,
  QuestionnaireConfig,
  QuestionnaireDraft,
  StoredResponse,
  StoredResponses,
} from './schemas';
import type { Topic, TopicCategory } from './topics';

import { CUSTOM_CATEGORY_ID, DEFAULT_TOPICS, TOPIC_CATEGORIES } from './topics';

/** Настройки новой анкеты: анонимно, все темы по умолчанию */
export const DEFAULT_CONFIG: QuestionnaireConfig = {
  anonymous: true,
  disabledTopicIds: [],
  customTopics: [],
};

/** Пустая анкета игрока */
export const EMPTY_DRAFT: QuestionnaireDraft = {
  answers: {},
  ownLines: '',
  ownVeils: '',
  comment: '',
};

/** Итог по теме для всего стола */
export type TopicVerdict = 'line' | 'veil' | 'allowed' | 'unanswered';

/** Сводка ответов по одной теме */
export interface TopicSummary {
  /** Тема */
  topic: Topic;
  /** Сколько ответили «Да» */
  yesCount: number;
  /** Сколько ответили «Возможно» */
  maybeCount: number;
  /** Сколько ответили «Нет» */
  noCount: number;
  /** Итог по самому строгому ответу */
  verdict: TopicVerdict;
}

/** Раздел анкеты с его темами */
export interface TopicGroup {
  /** Раздел */
  category: TopicCategory;
  /** Темы раздела в порядке показа */
  topics: Topic[];
}

/**
 * Темы анкеты с учётом настроек мастера.
 *
 * @param config - настройки мастера
 * @returns темы по умолчанию без убранных, затем темы мастера
 */
export function resolveTopics(config: QuestionnaireConfig): Topic[] {
  const disabled = new Set(config.disabledTopicIds);

  const defaults = DEFAULT_TOPICS.filter(
    (defaultTopic) => !disabled.has(defaultTopic.id),
  );

  const customs = config.customTopics.map((customTopic) => ({
    ...customTopic,
    categoryId: CUSTOM_CATEGORY_ID,
  }));

  return [...defaults, ...customs];
}

/**
 * Раскладывает темы по разделам; пустые разделы пропускаются.
 *
 * Тема с неизвестным разделом (прислана более новой версией модуля) попадает
 * в раздел тем мастера, чтобы не потеряться.
 *
 * @param topics - темы анкеты
 * @returns разделы с темами
 */
export function groupTopics(topics: readonly Topic[]): TopicGroup[] {
  const knownCategoryIds = new Set(
    TOPIC_CATEGORIES.map((category) => category.id),
  );

  return TOPIC_CATEGORIES.map((category) => ({
    category,
    topics: topics.filter((topic) => {
      const categoryId = knownCategoryIds.has(topic.categoryId)
        ? topic.categoryId
        : CUSTOM_CATEGORY_ID;

      return categoryId === category.id;
    }),
  })).filter((group) => group.topics.length > 0);
}

/**
 * Итог по теме: хоть одно «Нет» — линия, хоть одно «Возможно» — вуаль.
 *
 * @param answers - ответы всех игроков на тему
 * @returns итог для стола
 */
export function verdictOf(answers: readonly AnswerValue[]): TopicVerdict {
  if (answers.includes('no')) {
    return 'line';
  }

  if (answers.includes('maybe')) {
    return 'veil';
  }

  return answers.length > 0 ? 'allowed' : 'unanswered';
}

/**
 * Сводка ответов по каждой теме.
 *
 * @param topics - темы анкеты
 * @param responses - анкеты игроков
 * @returns сводка в порядке тем
 */
export function summarizeTopics(
  topics: readonly Topic[],
  responses: readonly StoredResponse[],
): TopicSummary[] {
  return topics.map((topic) => {
    const answers = responses
      .map((response) => response.answers[topic.id])
      .filter((answer): answer is AnswerValue => answer !== undefined);

    return {
      topic,
      yesCount: answers.filter((answer) => answer === 'yes').length,
      maybeCount: answers.filter((answer) => answer === 'maybe').length,
      noCount: answers.filter((answer) => answer === 'no').length,
      verdict: verdictOf(answers),
    };
  });
}

/**
 * Убирает подписи из сохранённых анкет — при переходе в анонимный режим.
 *
 * Необратимо: мастер, включивший анонимность, не должен иметь способа
 * вернуть имена.
 *
 * @param responses - анкеты мастера
 * @returns те же анкеты без подписей
 */
export function stripSignatures(responses: StoredResponses): StoredResponses {
  return Object.fromEntries(
    Object.entries(responses).map(([respondentId, response]) => [
      respondentId,
      { ...response, signature: null },
    ]),
  );
}

/**
 * Перемешивает массив (Фишер — Йетс) по криптостойкому генератору.
 *
 * В анонимном режиме свободные тексты показываются вперемешку, чтобы
 * порядок прихода анкет не выдавал авторов.
 *
 * @param source - исходный массив
 * @returns новый перемешанный массив
 */
export function shuffled<Element>(source: readonly Element[]): Element[] {
  const result = [...source];

  for (let i = result.length - 1; i > 0; i--) {
    const randomIndex = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
    const current = result[i]!;

    result[i] = result[randomIndex]!;
    result[randomIndex] = current;
  }

  return result;
}

/**
 * Свободные тексты анкет, непустые.
 *
 * @param responses - анкеты
 * @param field - какое поле собрать
 * @returns тексты с подписью автора (null в анонимном режиме)
 */
export function collectFreeTexts(
  responses: readonly StoredResponse[],
  field: 'ownLines' | 'ownVeils' | 'comment',
): Array<{ signature: string | null; text: string }> {
  return responses
    .map((response) => ({
      signature: response.signature,
      text: response[field].trim(),
    }))
    .filter((entry) => entry.text.length > 0);
}

/**
 * Делает ключ для новой темы мастера, уникальный среди тем.
 *
 * @param takenIds - уже занятые ключи
 * @returns ключ вида `custom-1`
 */
export function nextCustomTopicId(takenIds: ReadonlySet<string>): string {
  let index = 1;

  while (takenIds.has(`custom-${index}`)) {
    index++;
  }

  return `custom-${index}`;
}
