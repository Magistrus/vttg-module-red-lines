<script setup lang="ts">
  /**
   * Анкета игрока: темы с ответами «Да / Возможно / Нет», свои линии и вуали,
   * комментарий мастеру.
   *
   * Окно рисуется внутри модального окна хоста, поэтому здесь только
   * содержимое: ни заголовка, ни кнопки закрытия.
   */

  import type { AnswerValue } from '../model/schemas';
  import type { PlayerSession } from '../session/playerSession';

  import { computed } from 'vue';

  import { ANSWER_HINTS, ANSWER_LABELS } from '../model/constants';
  import { keyFingerprint } from '../model/crypto';
  import {
    DEFAULT_CONFIG,
    groupTopics,
    resolveTopics,
  } from '../model/questionnaire';
  import { ANSWER_VALUES, FREE_TEXT_MAX_LENGTH, SIGNATURE_MAX_LENGTH } from '../model/schemas';

  const props = defineProps<{
    /** Сторона игрока */
    session: PlayerSession;
  }>();

  // Сессия живёт всё время мира и не подменяется, поэтому ссылки на её поля
  // можно взять один раз.
  const {
    announcement,
    pendingAnnouncement,
    fingerprint,
    draft,
    signature,
    submission,
    needsConsent,
    isQueued,
  } = props.session;

  /** Темы: от мастера, а пока его нет — темы по умолчанию */
  const topicGroups = computed(() =>
    groupTopics(announcement.value?.topics ?? resolveTopics(DEFAULT_CONFIG)),
  );

  /** Подписывается ли анкета */
  const isSigned = computed(() =>
    announcement.value ? !announcement.value.anonymous : false,
  );

  /** Отправлена ли анкета в этот мир */
  const isSubmitted = computed(() => submission.value?.submitted ?? false);

  /** Отпечаток нового ключа, который ждёт подтверждения */
  const pendingFingerprint = computed(() =>
    pendingAnnouncement.value
      ? keyFingerprint(pendingAnnouncement.value.publicKey)
      : null,
  );

  /** Подпись кнопки отправки */
  const submitLabel = computed(() => {
    if (!announcement.value) {
      return 'Отправить, когда мастер зайдёт';
    }

    return isSubmitted.value ? 'Обновить анкету' : 'Отправить мастеру';
  });

  /** Сколько тем отмечено */
  const answeredCount = computed(() => Object.keys(draft.value.answers).length);

  /** Сколько тем всего */
  const topicCount = computed(() =>
    topicGroups.value.reduce((total, group) => total + group.topics.length, 0),
  );

  /**
   * Ставит ответ на тему; повторный щелчок по тому же ответу снимает его.
   *
   * @param topicId - ключ темы
   * @param value - ответ
   */
  function toggleAnswer(topicId: string, value: AnswerValue): void {
    const { [topicId]: previous, ...rest } = draft.value.answers;

    draft.value = {
      ...draft.value,
      answers: previous === value ? rest : { ...rest, [topicId]: value },
    };

    props.session.persistDraft();
  }

  /**
   * Классы кнопки ответа.
   *
   * @param topicId - ключ темы
   * @param value - ответ кнопки
   * @returns классы
   */
  function optionClasses(topicId: string, value: AnswerValue): string[] {
    return [
      'rl-choice__option',
      `rl-choice__option--${value}`,
      draft.value.answers[topicId] === value ? 'rl-choice__option--active' : '',
    ];
  }

  /** Сохраняет черновик после правки текста. */
  function handleTextChange(): void {
    props.session.persistDraft();
  }

  /** Отправляет анкету. */
  function handleSubmit(): void {
    props.session.submit();
  }

  /** Отменяет отправку из очереди. */
  function handleCancelQueued(): void {
    props.session.cancelQueued();
  }

  /** Отзывает анкету. */
  function handleWithdraw(): void {
    props.session.withdraw();
  }

  /** Принимает новый ключ мастера. */
  function handleAcceptKey(): void {
    props.session.acceptPendingAnnouncement();
  }
</script>

<template>
  <div class="rl-root">
    <p class="rl-muted">
      Отметьте, как вы относитесь к темам в игре. Ответы уходят мастеру в
      зашифрованном виде: другие игроки их не увидят. Можно пропускать темы и
      менять ответы в любой момент.
    </p>

    <div
      v-if="pendingFingerprint"
      class="rl-notice rl-notice--warning"
    >
      <span>
        В мире появился другой ключ мастера:
        <span class="rl-fingerprint">{{ pendingFingerprint }}</span>
        вместо
        <span class="rl-fingerprint">{{ fingerprint }}</span>.
        Так бывает, если мастер начал анкету заново. Сверьте отпечаток с
        мастером, прежде чем принять ключ.
      </span>
      <div class="rl-actions">
        <button
          class="rl-button"
          type="button"
          @click.left.exact.prevent="handleAcceptKey"
        >
          Отпечаток совпал, принять
        </button>
      </div>
    </div>

    <div
      v-if="!announcement"
      class="rl-notice"
    >
      Мастера пока нет в сети. Заполните анкету и нажмите «Отправить»: она
      уйдёт сама, как только мастер зайдёт в мир, пока это окно мира открыто.
      Черновик сохраняется у вас.
    </div>

    <div
      v-else
      class="rl-notice"
    >
      <span v-if="isSigned">
        <strong>С подписью.</strong> Мастер увидит ваши ответы и подпись ниже.
      </span>
      <span v-else>
        <strong>Анонимно.</strong> Мастер увидит ответы, но не узнает, чьи они.
      </span>
      <span class="rl-small rl-muted">
        Ключ мастера: <span class="rl-fingerprint">{{ fingerprint }}</span>.
        Попросите мастера назвать свой отпечаток: совпадает — анкета уйдёт
        именно ему.
      </span>
    </div>

    <div
      v-if="isQueued && !needsConsent"
      class="rl-notice"
    >
      Анкета ждёт мастера и уйдёт, как только он зайдёт в мир.
      <div class="rl-actions">
        <button
          class="rl-button"
          type="button"
          @click.left.exact.prevent="handleCancelQueued"
        >
          Не отправлять
        </button>
      </div>
    </div>

    <div
      v-if="needsConsent && isQueued"
      class="rl-notice rl-notice--warning"
    >
      Мастер зашёл и просит подписывать анкеты, поэтому ваша анкета пока не
      отправлена. Проверьте подпись и нажмите «Отправить мастеру» или
      откажитесь от отправки.
      <div class="rl-actions">
        <button
          class="rl-button"
          type="button"
          @click.left.exact.prevent="handleCancelQueued"
        >
          Не отправлять
        </button>
      </div>
    </div>

    <div
      v-else-if="needsConsent"
      class="rl-notice rl-notice--warning"
    >
      Мастер включил подписи. Ваша анкета была анонимной, поэтому повторно её
      не отправили. Отправьте её заново с подписью или отзовите.
    </div>

    <label
      v-if="isSigned"
      class="rl-section"
    >
      <span>Подпись</span>
      <input
        v-model="signature"
        class="rl-input"
        type="text"
        :maxlength="SIGNATURE_MAX_LENGTH"
        placeholder="Имя или персонаж"
        @change="handleTextChange"
      >
    </label>

    <div class="rl-chips rl-small rl-muted">
      <span
        v-for="value in ANSWER_VALUES"
        :key="value"
      >
        <strong>{{ ANSWER_LABELS[value] }}</strong> — {{ ANSWER_HINTS[value] }}
      </span>
    </div>

    <section
      v-for="group in topicGroups"
      :key="group.category.id"
      class="rl-section"
    >
      <h3 class="rl-section__title">
        {{ group.category.label }}
      </h3>
      <div
        v-for="topic in group.topics"
        :key="topic.id"
        class="rl-row"
      >
        <span class="rl-row__label">{{ topic.label }}</span>
        <div class="rl-choice">
          <button
            v-for="value in ANSWER_VALUES"
            :key="value"
            :class="optionClasses(topic.id, value)"
            type="button"
            @click.left.exact.prevent="toggleAnswer(topic.id, value)"
          >
            {{ ANSWER_LABELS[value] }}
          </button>
        </div>
      </div>
    </section>

    <section class="rl-section">
      <h3 class="rl-section__title">
        Свои темы
      </h3>
      <label class="rl-section">
        <span>Мои линии — чего в игре быть не должно</span>
        <textarea
          v-model="draft.ownLines"
          class="rl-textarea"
          :maxlength="FREE_TEXT_MAX_LENGTH"
          @change="handleTextChange"
        />
      </label>
      <label class="rl-section">
        <span>Мои вуали — что только за кадром</span>
        <textarea
          v-model="draft.ownVeils"
          class="rl-textarea"
          :maxlength="FREE_TEXT_MAX_LENGTH"
          @change="handleTextChange"
        />
      </label>
      <label class="rl-section">
        <span>Комментарий мастеру</span>
        <textarea
          v-model="draft.comment"
          class="rl-textarea"
          :maxlength="FREE_TEXT_MAX_LENGTH"
          @change="handleTextChange"
        />
      </label>
    </section>

    <span class="rl-small rl-muted">
      Отмечено тем: {{ answeredCount }} из {{ topicCount }}.
      <template v-if="isSubmitted">Анкета отправлена.</template>
    </span>

    <div class="rl-actions">
      <button
        class="rl-button rl-button--primary"
        type="button"
        :disabled="isQueued && !announcement"
        @click.left.exact.prevent="handleSubmit"
      >
        {{ submitLabel }}
      </button>
      <button
        v-if="isSubmitted && announcement"
        class="rl-button rl-button--danger"
        type="button"
        @click.left.exact.prevent="handleWithdraw"
      >
        Отозвать анкету
      </button>
    </div>
  </div>
</template>
