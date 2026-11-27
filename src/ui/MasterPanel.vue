<script setup lang="ts">
  /**
   * Окно мастера: сводка ответов игроков и настройки анкеты.
   *
   * В анонимном режиме окно показывает только счётчики по темам и свободные
   * тексты вперемешку — без порядка прихода анкет, по которому можно было бы
   * угадать автора.
   */

  import type { AnswerValue, StoredResponse } from '../model/schemas';
  import type { TopicSummary } from '../model/questionnaire';
  import type { MasterSession } from '../session/masterSession';

  import { computed, ref } from 'vue';

  import { ANSWER_LABELS, VERDICT_LABELS } from '../model/constants';
  import {
    collectFreeTexts,
    groupTopics,
    nextCustomTopicId,
    resolveTopics,
    shuffled,
    summarizeTopics,
  } from '../model/questionnaire';
  import { ANSWER_VALUES, TOPIC_LABEL_MAX_LENGTH, TOPICS_MAX_COUNT } from '../model/schemas';
  import { DEFAULT_TOPICS, TOPIC_CATEGORIES } from '../model/topics';

  const props = defineProps<{
    /** Сторона мастера */
    session: MasterSession;
  }>();

  // Сессия живёт всё время мира и не подменяется.
  const {
    isReady,
    errorMessage,
    config,
    responses,
    fingerprint,
    foreignKeyFingerprint,
  } = props.session;

  /** Вкладки окна */
  type PanelTab = 'summary' | 'settings';

  const activeTab = ref<PanelTab>('summary');
  const newTopicLabel = ref('');

  /** Анкеты списком */
  const responseList = computed(() => Object.values(responses.value));

  /** Темы анкеты */
  const topics = computed(() => resolveTopics(config.value));

  /** Сводка по темам */
  const topicSummaries = computed(() =>
    summarizeTopics(topics.value, responseList.value),
  );

  /** Сводка, разложенная по разделам */
  const summaryGroups = computed(() => {
    const byTopicId = new Map(
      topicSummaries.value.map((summary) => [summary.topic.id, summary]),
    );

    return groupTopics(topics.value).map((group) => ({
      category: group.category,
      summaries: group.topics
        .map((topic) => byTopicId.get(topic.id))
        .filter((summary): summary is TopicSummary => summary !== undefined),
    }));
  });

  /** Темы-линии стола */
  const lineTopics = computed(() =>
    topicSummaries.value.filter((summary) => summary.verdict === 'line'),
  );

  /** Темы-вуали стола */
  const veilTopics = computed(() =>
    topicSummaries.value.filter((summary) => summary.verdict === 'veil'),
  );

  /**
   * Свободные тексты; в анонимном режиме — вперемешку.
   *
   * @param field - поле анкеты
   * @returns тексты
   */
  function freeTexts(
    field: 'ownLines' | 'ownVeils' | 'comment',
  ): Array<{ signature: string | null; text: string }> {
    const texts = collectFreeTexts(responseList.value, field);

    return config.value.anonymous ? shuffled(texts) : texts;
  }

  /** Свободные тексты по разделам */
  const freeTextSections = computed(() =>
    [
      { id: 'ownLines', title: 'Свои линии игроков', texts: freeTexts('ownLines') },
      { id: 'ownVeils', title: 'Свои вуали игроков', texts: freeTexts('ownVeils') },
      { id: 'comment', title: 'Комментарии мастеру', texts: freeTexts('comment') },
    ].filter((section) => section.texts.length > 0),
  );

  /** Подпись числа анкет */
  const responseCountLabel = computed(() => {
    const count = responseList.value.length;

    return count === 0 ? 'Анкет пока нет' : `Получено анкет: ${count}`;
  });

  /** Убранные темы по умолчанию */
  const disabledTopicIds = computed(() => new Set(config.value.disabledTopicIds));

  /** Темы по умолчанию по разделам — для настроек */
  const defaultTopicGroups = computed(() =>
    TOPIC_CATEGORIES.map((category) => ({
      category,
      topics: DEFAULT_TOPICS.filter((topic) => topic.categoryId === category.id),
    })).filter((group) => group.topics.length > 0),
  );

  /** Можно ли добавить тему */
  const canAddTopic = computed(
    () =>
      newTopicLabel.value.trim().length > 0
      && config.value.customTopics.length < TOPICS_MAX_COUNT,
  );

  /**
   * Кто как ответил на тему — только в режиме с подписью.
   *
   * @param topicId - ключ темы
   * @returns строки «ответ: подписи» для непустых ответов
   */
  function signatureLines(
    topicId: string,
  ): Array<{ value: AnswerValue; label: string; names: string }> {
    if (config.value.anonymous) {
      return [];
    }

    return ANSWER_VALUES.map((value) => ({
      value,
      label: ANSWER_LABELS[value],
      names: responseList.value
        .filter((response: StoredResponse) => response.answers[topicId] === value)
        .map((response) => response.signature ?? 'без подписи')
        .join(', '),
    })).filter((line) => line.names.length > 0);
  }

  /**
   * Переключает вкладку.
   *
   * @param tab - вкладка
   */
  function selectTab(tab: PanelTab): void {
    activeTab.value = tab;
  }

  /**
   * Классы вкладки.
   *
   * @param tab - вкладка
   * @returns классы
   */
  function tabClasses(tab: PanelTab): string[] {
    return ['rl-tab', activeTab.value === tab ? 'rl-tab--active' : ''];
  }

  /**
   * Меняет режим анонимности.
   *
   * @param event - событие флажка
   */
  function handleAnonymousChange(event: Event): void {
    const target = event.target;

    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    const anonymous = target.checked;

    if (
      anonymous
      && responseList.value.length > 0
      && !window.confirm('Имена в уже полученных анкетах будут удалены безвозвратно. Продолжить?')
    ) {
      target.checked = false;

      return;
    }

    void props.session.updateConfig({ ...config.value, anonymous });
  }

  /**
   * Включает или убирает тему по умолчанию.
   *
   * @param topicId - ключ темы
   */
  function toggleDefaultTopic(topicId: string): void {
    const disabled = disabledTopicIds.value.has(topicId)
      ? config.value.disabledTopicIds.filter((disabledId) => disabledId !== topicId)
      : [...config.value.disabledTopicIds, topicId];

    void props.session.updateConfig({ ...config.value, disabledTopicIds: disabled });
  }

  /** Добавляет тему мастера. */
  function addCustomTopic(): void {
    const label = newTopicLabel.value.trim().slice(0, TOPIC_LABEL_MAX_LENGTH);

    if (!label || !canAddTopic.value) {
      return;
    }

    const takenIds = new Set(config.value.customTopics.map((topic) => topic.id));

    void props.session.updateConfig({
      ...config.value,
      customTopics: [
        ...config.value.customTopics,
        { id: nextCustomTopicId(takenIds), label },
      ],
    });

    newTopicLabel.value = '';
  }

  /**
   * Удаляет тему мастера.
   *
   * @param topicId - ключ темы
   */
  function removeCustomTopic(topicId: string): void {
    void props.session.updateConfig({
      ...config.value,
      customTopics: config.value.customTopics.filter(
        (topic) => topic.id !== topicId,
      ),
    });
  }

  /** Начинает анкету заново. */
  function handleRestart(): void {
    if (
      window.confirm(
        'Все полученные анкеты удалятся, а ключ сменится. Игрокам придётся принять новый ключ и отправить анкету снова (их черновики сохранятся). Продолжить?',
      )
    ) {
      void props.session.restart();
    }
  }
</script>

<template>
  <div class="rl-root">
    <div
      v-if="errorMessage"
      class="rl-notice rl-notice--error"
    >
      {{ errorMessage }}
    </div>

    <div
      v-if="foreignKeyFingerprint"
      class="rl-notice rl-notice--warning"
    >
      Кто-то в мире рассылает ключ
      <span class="rl-fingerprint">{{ foreignKeyFingerprint }}</span>
      от имени мастера. Ваш ключ —
      <span class="rl-fingerprint">{{ fingerprint }}</span>: попросите игроков
      сверить его в своей анкете.
    </div>

    <p
      v-if="!isReady && !errorMessage"
      class="rl-muted"
    >
      Загрузка…
    </p>

    <template v-else-if="isReady">
      <div class="rl-tabs">
        <button
          :class="tabClasses('summary')"
          type="button"
          @click.left.exact.prevent="selectTab('summary')"
        >
          Ответы
        </button>
        <button
          :class="tabClasses('settings')"
          type="button"
          @click.left.exact.prevent="selectTab('settings')"
        >
          Настройки
        </button>
      </div>

      <template v-if="activeTab === 'summary'">
        <div class="rl-notice">
          <span>
            {{ responseCountLabel }}.
            {{ config.anonymous ? 'Анкета анонимная.' : 'Анкета с подписью.' }}
          </span>
          <span class="rl-small rl-muted">
            Ваш ключ: <span class="rl-fingerprint">{{ fingerprint }}</span>.
            Назовите его игрокам — они сверят отпечаток в своей анкете.
          </span>
        </div>

        <section class="rl-section">
          <h3 class="rl-section__title">
            Линии стола
          </h3>
          <div
            v-if="lineTopics.length > 0"
            class="rl-chips"
          >
            <span
              v-for="summary in lineTopics"
              :key="summary.topic.id"
              class="rl-chip rl-chip--line"
            >
              {{ summary.topic.label }}
            </span>
          </div>
          <span
            v-else
            class="rl-muted rl-small"
          >
            Нет
          </span>
        </section>

        <section class="rl-section">
          <h3 class="rl-section__title">
            Вуали стола
          </h3>
          <div
            v-if="veilTopics.length > 0"
            class="rl-chips"
          >
            <span
              v-for="summary in veilTopics"
              :key="summary.topic.id"
              class="rl-chip rl-chip--veil"
            >
              {{ summary.topic.label }}
            </span>
          </div>
          <span
            v-else
            class="rl-muted rl-small"
          >
            Нет
          </span>
        </section>

        <section
          v-for="section in freeTextSections"
          :key="section.id"
          class="rl-section"
        >
          <h3 class="rl-section__title">
            {{ section.title }}
          </h3>
          <blockquote
            v-for="(entry, index) in section.texts"
            :key="index"
            class="rl-quote"
          >
            {{ entry.text }}
            <template v-if="entry.signature">
              <br><span class="rl-small rl-muted">— {{ entry.signature }}</span>
            </template>
          </blockquote>
        </section>

        <section
          v-for="group in summaryGroups"
          :key="group.category.id"
          class="rl-section"
        >
          <h3 class="rl-section__title">
            {{ group.category.label }}
          </h3>
          <div
            v-for="summary in group.summaries"
            :key="summary.topic.id"
            class="rl-row"
          >
            <span class="rl-row__label">
              {{ summary.topic.label }}
              <span
                v-for="line in signatureLines(summary.topic.id)"
                :key="line.value"
                class="rl-signatures rl-small rl-muted"
              >{{ line.label }}: {{ line.names }}</span>
            </span>
            <span class="rl-counts rl-muted">
              <span>Да {{ summary.yesCount }}</span>
              <span>Возм. {{ summary.maybeCount }}</span>
              <span>Нет {{ summary.noCount }}</span>
            </span>
            <span :class="['rl-chip', `rl-chip--${summary.verdict}`]">
              {{ VERDICT_LABELS[summary.verdict] }}
            </span>
          </div>
        </section>
      </template>

      <template v-else>
        <label class="rl-checkbox">
          <input
            type="checkbox"
            :checked="config.anonymous"
            @change="handleAnonymousChange"
          >
          <span>
            <strong>Анонимная анкета</strong><br>
            <span class="rl-small rl-muted">
              Вы видите только сколько игроков как ответили, без имён. Если
              выключить, игроки подписывают анкету, а анонимно отправленные
              анкеты без их согласия подписанными не станут.
            </span>
          </span>
        </label>

        <section
          v-for="group in defaultTopicGroups"
          :key="group.category.id"
          class="rl-section"
        >
          <h3 class="rl-section__title">
            {{ group.category.label }}
          </h3>
          <label
            v-for="topic in group.topics"
            :key="topic.id"
            class="rl-checkbox"
          >
            <input
              type="checkbox"
              :checked="!disabledTopicIds.has(topic.id)"
              @change="toggleDefaultTopic(topic.id)"
            >
            <span>{{ topic.label }}</span>
          </label>
        </section>

        <section class="rl-section">
          <h3 class="rl-section__title">
            Темы мастера
          </h3>
          <div
            v-for="topic in config.customTopics"
            :key="topic.id"
            class="rl-row"
          >
            <span class="rl-row__label">{{ topic.label }}</span>
            <button
              class="rl-button rl-button--danger"
              type="button"
              @click.left.exact.prevent="removeCustomTopic(topic.id)"
            >
              Убрать
            </button>
          </div>
          <form
            class="rl-actions"
            @submit.prevent="addCustomTopic"
          >
            <input
              v-model="newTopicLabel"
              class="rl-input"
              type="text"
              :maxlength="TOPIC_LABEL_MAX_LENGTH"
              placeholder="Новая тема, например «Клоуны»"
            >
            <button
              class="rl-button"
              type="submit"
              :disabled="!canAddTopic"
            >
              Добавить тему
            </button>
          </form>
        </section>

        <section class="rl-section">
          <h3 class="rl-section__title">
            Начать заново
          </h3>
          <span class="rl-small rl-muted">
            Удаляет все ответы и меняет ключ. Нужно, например, для новой
            кампании с другим составом.
          </span>
          <div class="rl-actions">
            <button
              class="rl-button rl-button--danger"
              type="button"
              @click.left.exact.prevent="handleRestart"
            >
              Начать анкету заново
            </button>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>
