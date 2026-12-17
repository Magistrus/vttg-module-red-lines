/**
 * Сторона игрока: анкета, шифрование и отправка мастеру.
 *
 * Анкета уходит только мастерам мира (`to: 'gm'`) и к тому же зашифрована
 * ключом мастера: сервер и другой мастер с подменённым ключом её не прочтут. Ключ приходит объявлением мастера; если в мире
 * появляется второй ключ, игрок подтверждает его сам, сверив отпечаток.
 *
 * @module session/playerSession
 */

import type { ComputedRef, Ref } from 'vue';

import type { Submission } from '../model/playerStorage';
import type {
  Announcement,
  QuestionnaireDraft,
  SealedMessage,
} from '../model/schemas';
import type { VttgModuleApi } from '../types/vttg';

import { computed, ref } from 'vue';
import { z } from 'zod';

import { SOCKET_EVENTS } from '../model/constants';
import {
  generateRespondentId,
  keyFingerprint,
  sealForMaster,
} from '../model/crypto';
import {
  draftForTopics,
  loadDraft,
  loadSubmission,
  saveDraft,
  saveSubmission,
} from '../model/playerStorage';
import { announcementSchema, PROTOCOL_VERSION } from '../model/schemas';
import { decideResend } from './resendPolicy';

/** Адресат событий игрока: только мастера мира */
const GM_ONLY = { to: 'gm' } as const;

/** Просьба мастера прислать анкеты */
const collectRequestSchema = z.object({
  protocol: z.literal(PROTOCOL_VERSION),
  publicKey: z.string().min(1).max(128),
});

/** Состояние и действия игрока */
export interface PlayerSession {
  /** Действующее объявление мастера; `null` — мастер ещё не в сети */
  announcement: Ref<Announcement | null>;
  /** Другое объявление, ждущее подтверждения игрока */
  pendingAnnouncement: Ref<Announcement | null>;
  /** Отпечаток действующего ключа мастера */
  fingerprint: ComputedRef<string | null>;
  /** Черновик анкеты */
  draft: Ref<QuestionnaireDraft>;
  /** Подпись для неанонимной анкеты */
  signature: Ref<string>;
  /** Состояние отправки в этом мире */
  submission: Ref<Submission | null>;
  /** Мастер включил подписи, а анкета отправлялась анонимно */
  needsConsent: Ref<boolean>;
  /** Анкета ждёт мастера: уйдёт, как только он объявит ключ */
  isQueued: Ref<boolean>;
  /** Сохраняет черновик в браузере */
  persistDraft: () => void;
  /** Шифрует и отправляет анкету мастеру; без мастера — ставит в очередь */
  submit: () => void;
  /** Отменяет отправку из очереди */
  cancelQueued: () => void;
  /** Просит мастера удалить анкету */
  withdraw: () => void;
  /** Принимает новый ключ мастера */
  acceptPendingAnnouncement: () => void;
}

/**
 * Подпись по умолчанию: имена персонажей игрока.
 *
 * @param api - API хоста
 * @returns имена персонажей через запятую или пустая строка
 */
function defaultSignature(api: VttgModuleApi): string {
  const userId = api.scene.getLoggedUserId();

  if (!userId) {
    return '';
  }

  return api.scene
    .getAllActors()
    .filter((actor) => actor.ownerIds?.includes(userId))
    .map((actor) => actor.name)
    .join(', ');
}

/**
 * Создаёт сторону игрока и подписывает её на события сокета.
 *
 * @param api - API хоста
 * @returns состояние и действия игрока
 */
export function createPlayerSession(api: VttgModuleApi): PlayerSession {
  const stored = loadDraft();
  const announcement = ref<Announcement | null>(null);
  const pendingAnnouncement = ref<Announcement | null>(null);
  const draft = ref<QuestionnaireDraft>(stored.draft);
  const signature = ref(stored.signature);
  const submission = ref<Submission | null>(null);
  const needsConsent = ref(false);
  // Очередь живёт только в памяти: мир игроку неизвестен, и анкета из
  // браузерного хранилища могла бы уйти мастеру совсем другого мира.
  const isQueued = ref(false);

  const fingerprint = computed(() =>
    announcement.value ? keyFingerprint(announcement.value.publicKey) : null,
  );

  /** Сохраняет черновик в браузере. */
  function persistDraft(): void {
    saveDraft({ draft: draft.value, signature: signature.value });
  }

  /**
   * Шифрует сообщение ключом мастера и рассылает его.
   *
   * @param message - сообщение мастеру
   * @param publicKey - открытый ключ мастера
   */
  function sendSealed(message: SealedMessage, publicKey: string): void {
    api.socket.emit(
      SOCKET_EVENTS.sealed,
      sealForMaster(JSON.stringify(message), publicKey),
      GM_ONLY,
    );
  }

  /**
   * Отправляет анкету по текущему объявлению.
   *
   * @param signed - подписывать ли анкету
   */
  function sendResponse(signed: boolean): void {
    const current = announcement.value;
    const currentFingerprint = fingerprint.value;

    if (!current || !currentFingerprint) {
      return;
    }

    const topicIds = new Set(current.topics.map((topic) => topic.id));
    const respondentId = submission.value?.respondentId ?? generateRespondentId();
    const trimmedSignature = signature.value.trim();

    sendSealed(
      {
        kind: 'response',
        respondentId,
        signature: signed && trimmedSignature ? trimmedSignature : null,
        submittedAt: Date.now(),
        ...draftForTopics(draft.value, topicIds),
      },
      current.publicKey,
    );

    submission.value = {
      respondentId,
      submitted: true,
      submittedAnonymously: !signed,
    };

    saveSubmission(currentFingerprint, submission.value);
    needsConsent.value = false;
    isQueued.value = false;
  }

  /**
   * Делает объявление действующим.
   *
   * @param next - объявление мастера
   */
  function applyAnnouncement(next: Announcement): void {
    announcement.value = next;
    pendingAnnouncement.value = null;
    submission.value = loadSubmission(keyFingerprint(next.publicKey));
    needsConsent.value =
      decideResend(submission.value, next.anonymous) === 'needs-consent';

    if (!isQueued.value) {
      return;
    }

    // Анкета из очереди уходит сама только анонимно: что мастер просит
    // подпись, игрок узнаёт лишь сейчас, и подписывать за него нельзя.
    if (next.anonymous) {
      sendResponse(false);
    } else {
      needsConsent.value = true;
    }
  }

  /**
   * Принимает объявление мастера.
   *
   * Первое объявление за сессию принимается сразу. Новое объявление с тем же
   * ключом — это смена режима или тем. Объявление с другим ключом ждёт
   * подтверждения: так подделку ключа игроком нельзя провести молча.
   *
   * @param payload - сырое событие
   */
  function handleAnnouncement(payload: unknown): void {
    const parsed = announcementSchema.safeParse(payload);

    if (!parsed.success) {
      return;
    }

    if (
      announcement.value
      && announcement.value.publicKey !== parsed.data.publicKey
    ) {
      pendingAnnouncement.value = parsed.data;

      return;
    }

    applyAnnouncement(parsed.data);
  }

  /**
   * Пересылает отправленную анкету по просьбе мастера.
   *
   * @param payload - сырое событие
   */
  function handleCollect(payload: unknown): void {
    const parsed = collectRequestSchema.safeParse(payload);
    const current = announcement.value;

    if (!parsed.success || !current || parsed.data.publicKey !== current.publicKey) {
      return;
    }

    const decision = decideResend(submission.value, current.anonymous);

    if (decision === 'resend-anonymous') {
      sendResponse(false);
    } else if (decision === 'resend-signed') {
      sendResponse(true);
    } else if (decision === 'needs-consent') {
      needsConsent.value = true;
    }
  }

  /** Шифрует и отправляет анкету мастеру; без мастера — ставит в очередь. */
  function submit(): void {
    persistDraft();

    if (!announcement.value) {
      isQueued.value = true;

      return;
    }

    sendResponse(!announcement.value.anonymous);
  }

  /** Отменяет отправку из очереди. */
  function cancelQueued(): void {
    isQueued.value = false;
    needsConsent.value = false;
  }

  /** Просит мастера удалить анкету. */
  function withdraw(): void {
    const current = announcement.value;
    const currentFingerprint = fingerprint.value;

    if (!current || !currentFingerprint || !submission.value) {
      return;
    }

    sendSealed(
      { kind: 'withdraw', respondentId: submission.value.respondentId },
      current.publicKey,
    );

    submission.value = { ...submission.value, submitted: false };
    saveSubmission(currentFingerprint, submission.value);
    needsConsent.value = false;
  }

  /** Принимает новый ключ мастера. */
  function acceptPendingAnnouncement(): void {
    if (pendingAnnouncement.value) {
      applyAnnouncement(pendingAnnouncement.value);
    }
  }

  if (!signature.value) {
    signature.value = defaultSignature(api);
  }

  api.socket.on(SOCKET_EVENTS.announce, handleAnnouncement);
  api.socket.on(SOCKET_EVENTS.collect, handleCollect);
  api.socket.emit(SOCKET_EVENTS.hello, { protocol: PROTOCOL_VERSION }, GM_ONLY);

  return {
    announcement,
    pendingAnnouncement,
    fingerprint,
    draft,
    signature,
    submission,
    needsConsent,
    isQueued,
    persistDraft,
    submit,
    cancelQueued,
    withdraw,
    acceptPendingAnnouncement,
  };
}
