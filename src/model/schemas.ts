/**
 * Схемы данных модуля: настройки мастера, анкета игрока и сообщения сокета.
 *
 * Всё, что приходит по сокету, может прислать любой участник мира, поэтому
 * каждое сообщение проверяется схемой до использования, а длины строк и
 * размеры коллекций ограничены.
 *
 * @module model/schemas
 */

import { z } from 'zod';

/** Версия протокола обмена между клиентами модуля */
export const PROTOCOL_VERSION = 1;

/** Ответ на тему анкеты */
export const ANSWER_VALUES = ['yes', 'maybe', 'no'] as const;

/** Ответ на тему анкеты */
export type AnswerValue = (typeof ANSWER_VALUES)[number];

/** Наибольшая длина подписи темы */
export const TOPIC_LABEL_MAX_LENGTH = 200;

/** Наибольшее число тем в анкете */
export const TOPICS_MAX_COUNT = 200;

/** Наибольшая длина свободного текста игрока */
export const FREE_TEXT_MAX_LENGTH = 2000;

/** Наибольшая длина подписи игрока */
export const SIGNATURE_MAX_LENGTH = 80;

/** Наибольшая длина шифротекста в сообщении, символов base64 */
const SEALED_MAX_LENGTH = 64_000;

/** Длина ключа темы */
const TOPIC_ID_MAX_LENGTH = 64;

/** Длина идентификатора анкеты */
const RESPONDENT_ID_MAX_LENGTH = 64;

/** Ключ темы */
const topicIdSchema = z.string().min(1).max(TOPIC_ID_MAX_LENGTH);

/** Тема анкеты */
export const topicSchema = z.object({
  id: topicIdSchema,
  label: z.string().min(1).max(TOPIC_LABEL_MAX_LENGTH),
  categoryId: z.string().min(1).max(TOPIC_ID_MAX_LENGTH),
});

/** Тема, добавленная мастером */
export const customTopicSchema = z.object({
  id: topicIdSchema,
  label: z.string().min(1).max(TOPIC_LABEL_MAX_LENGTH),
});

/** Тема, добавленная мастером */
export type CustomTopic = z.infer<typeof customTopicSchema>;

/** Настройки анкеты, которые хранит мастер */
export const questionnaireConfigSchema = z.object({
  /** Анонимна ли анкета: мастер не видит, кто ответил */
  anonymous: z.boolean(),
  /** Темы по умолчанию, которые мастер убрал из анкеты */
  disabledTopicIds: z.array(topicIdSchema).max(TOPICS_MAX_COUNT),
  /** Темы, которые мастер добавил сам */
  customTopics: z.array(customTopicSchema).max(TOPICS_MAX_COUNT),
});

/** Настройки анкеты, которые хранит мастер */
export type QuestionnaireConfig = z.infer<typeof questionnaireConfigSchema>;

/** Ответы на темы: ключ темы → ответ */
const answersSchema = z.record(topicIdSchema, z.enum(ANSWER_VALUES));

/** Ответы на темы: ключ темы → ответ */
export type Answers = z.infer<typeof answersSchema>;

/** Содержимое анкеты, которое игрок заполняет */
export const questionnaireDraftSchema = z.object({
  answers: answersSchema,
  ownLines: z.string().max(FREE_TEXT_MAX_LENGTH),
  ownVeils: z.string().max(FREE_TEXT_MAX_LENGTH),
  comment: z.string().max(FREE_TEXT_MAX_LENGTH),
});

/** Содержимое анкеты, которое игрок заполняет */
export type QuestionnaireDraft = z.infer<typeof questionnaireDraftSchema>;

/**
 * Анкета в расшифрованном виде.
 *
 * `respondentId` — случайный номер, который игрок держит у себя: по нему
 * повторная анкета заменяет прежнюю. `signature` пуст в анонимном режиме.
 */
export const sealedResponseSchema = questionnaireDraftSchema.extend({
  kind: z.literal('response'),
  respondentId: z.string().min(1).max(RESPONDENT_ID_MAX_LENGTH),
  signature: z.string().max(SIGNATURE_MAX_LENGTH).nullable(),
  submittedAt: z.number().int().nonnegative(),
});

/** Анкета в расшифрованном виде */
export type SealedResponse = z.infer<typeof sealedResponseSchema>;

/** Просьба игрока удалить его анкету */
export const sealedWithdrawalSchema = z.object({
  kind: z.literal('withdraw'),
  respondentId: z.string().min(1).max(RESPONDENT_ID_MAX_LENGTH),
});

/** Просьба игрока удалить его анкету */
export type SealedWithdrawal = z.infer<typeof sealedWithdrawalSchema>;

/** Любое зашифрованное сообщение игрока мастеру */
export const sealedMessageSchema = z.discriminatedUnion('kind', [
  sealedResponseSchema,
  sealedWithdrawalSchema,
]);

/** Любое зашифрованное сообщение игрока мастеру */
export type SealedMessage = z.infer<typeof sealedMessageSchema>;

/** Анкета, сохранённая у мастера */
export const storedResponseSchema = sealedResponseSchema
  .omit({ kind: true })
  .extend({ receivedAt: z.number().int().nonnegative() });

/** Анкета, сохранённая у мастера */
export type StoredResponse = z.infer<typeof storedResponseSchema>;

/** Все анкеты мира у мастера: идентификатор анкеты → анкета */
export const storedResponsesSchema = z.record(
  z.string().min(1).max(RESPONDENT_ID_MAX_LENGTH),
  storedResponseSchema,
);

/** Все анкеты мира у мастера */
export type StoredResponses = z.infer<typeof storedResponsesSchema>;

/** Ключевая пара мастера в base64 */
export const masterKeyPairSchema = z.object({
  publicKey: z.string().min(1).max(128),
  secretKey: z.string().min(1).max(128),
});

/** Ключевая пара мастера в base64 */
export type MasterKeyPair = z.infer<typeof masterKeyPairSchema>;

/** Сообщение мастера всем: открытый ключ, режим и темы анкеты */
export const announcementSchema = z.object({
  protocol: z.literal(PROTOCOL_VERSION),
  publicKey: z.string().min(1).max(128),
  anonymous: z.boolean(),
  topics: z.array(topicSchema).max(TOPICS_MAX_COUNT * 2),
});

/** Сообщение мастера всем: открытый ключ, режим и темы анкеты */
export type Announcement = z.infer<typeof announcementSchema>;

/** Зашифрованный конверт: виден всем, прочитать может только мастер */
export const envelopeSchema = z.object({
  protocol: z.literal(PROTOCOL_VERSION),
  /** Открытый ключ мастера, которым конверт зашифрован */
  recipientKey: z.string().min(1).max(128),
  /** Одноразовый открытый ключ отправителя */
  ephemeralKey: z.string().min(1).max(128),
  nonce: z.string().min(1).max(64),
  ciphertext: z.string().min(1).max(SEALED_MAX_LENGTH),
});

/** Зашифрованный конверт */
export type Envelope = z.infer<typeof envelopeSchema>;
