/**
 * Сторона мастера: ключ, настройки анкеты и приём ответов игроков.
 *
 * Только клиент мастера знает закрытый ключ (он лежит в настройках модуля,
 * а их сервер отдаёт лишь мастеру), поэтому только здесь анкеты
 * расшифровываются и сохраняются.
 *
 * @module session/masterSession
 */

import type { Ref } from 'vue';
import type { z } from 'zod';

import type {
  Announcement,
  MasterKeyPair,
  QuestionnaireConfig,
  StoredResponses,
} from '../model/schemas';
import type { VttgModuleApi } from '../types/vttg';

import { ref } from 'vue';

import { MODULE_ID, SETTINGS_KEYS, SOCKET_EVENTS } from '../model/constants';
import {
  generateMasterKeyPair,
  keyFingerprint,
  openAsMaster,
} from '../model/crypto';
import {
  DEFAULT_CONFIG,
  resolveTopics,
  stripSignatures,
} from '../model/questionnaire';
import {
  announcementSchema,
  envelopeSchema,
  masterKeyPairSchema,
  PROTOCOL_VERSION,
  questionnaireConfigSchema,
  sealedMessageSchema,
  storedResponsesSchema,
} from '../model/schemas';

/** Состояние и действия мастера */
export interface MasterSession {
  /** Загружены ли настройки и ключ */
  isReady: Ref<boolean>;
  /** Текст ошибки загрузки или сохранения */
  errorMessage: Ref<string | null>;
  /** Настройки анкеты */
  config: Ref<QuestionnaireConfig>;
  /** Анкеты игроков */
  responses: Ref<StoredResponses>;
  /** Отпечаток ключа мастера для сверки с игроками */
  fingerprint: Ref<string>;
  /** Кто-то в мире рассылает чужой ключ от имени мастера */
  foreignKeyFingerprint: Ref<string | null>;
  /** Меняет настройки анкеты */
  updateConfig: (nextConfig: QuestionnaireConfig) => Promise<void>;
  /** Новый ключ и пустые ответы: игроки заполняют анкету заново */
  restart: () => Promise<void>;
}

/**
 * Читает настройку и проверяет её схемой.
 *
 * @param api - API хоста
 * @param key - ключ настройки
 * @param schema - схема значения
 * @returns значение или `null`, если его нет или оно битое
 */
async function readSetting<Value>(
  api: VttgModuleApi,
  key: string,
  schema: z.ZodType<Value, z.ZodTypeDef, unknown>,
): Promise<Value | null> {
  const raw = await api.settings.get(MODULE_ID, key);

  if (raw === undefined || raw === null) {
    return null;
  }

  const parsed = schema.safeParse(raw);

  return parsed.success ? parsed.data : null;
}

/**
 * Создаёт сторону мастера и подписывает её на события сокета.
 *
 * @param api - API хоста
 * @returns состояние и действия мастера
 */
export function createMasterSession(api: VttgModuleApi): MasterSession {
  const isReady = ref(false);
  const errorMessage = ref<string | null>(null);
  const config = ref<QuestionnaireConfig>(DEFAULT_CONFIG);
  const responses = ref<StoredResponses>({});
  const fingerprint = ref('');
  const foreignKeyFingerprint = ref<string | null>(null);

  let keyPair: MasterKeyPair | null = null;

  /** Объявляет всем ключ, режим и темы анкеты. */
  function announce(): void {
    if (!keyPair) {
      return;
    }

    const announcement: Announcement = {
      protocol: PROTOCOL_VERSION,
      publicKey: keyPair.publicKey,
      anonymous: config.value.anonymous,
      topics: resolveTopics(config.value),
    };

    api.socket.emit(MODULE_ID, SOCKET_EVENTS.announce, announcement);
  }

  /** Просит игроков прислать отправленные анкеты заново. */
  function collect(): void {
    if (!keyPair) {
      return;
    }

    api.socket.emit(MODULE_ID, SOCKET_EVENTS.collect, {
      protocol: PROTOCOL_VERSION,
      publicKey: keyPair.publicKey,
    });
  }

  /**
   * Сохраняет анкеты в настройки мира.
   *
   * @param nextResponses - новые анкеты
   */
  async function saveResponses(nextResponses: StoredResponses): Promise<void> {
    responses.value = nextResponses;

    try {
      await api.settings.set(MODULE_ID, SETTINGS_KEYS.responses, nextResponses);
    } catch (error) {
      errorMessage.value = `Не удалось сохранить ответы: ${String(error)}`;
    }
  }

  /**
   * Принимает зашифрованное сообщение игрока.
   *
   * @param payload - сырое событие сокета
   */
  async function handleSealed(payload: unknown): Promise<void> {
    const envelope = envelopeSchema.safeParse(payload);

    if (!envelope.success || !keyPair) {
      return;
    }

    const plaintext = openAsMaster(envelope.data, keyPair);

    if (plaintext === null) {
      return;
    }

    let decoded: unknown;

    try {
      decoded = JSON.parse(plaintext);
    } catch {
      return;
    }

    const message = sealedMessageSchema.safeParse(decoded);

    if (!message.success) {
      return;
    }

    if (message.data.kind === 'withdraw') {
      const { [message.data.respondentId]: _withdrawn, ...rest } = responses.value;

      await saveResponses(rest);

      return;
    }

    const { kind: _kind, ...response } = message.data;

    await saveResponses({
      ...responses.value,
      [response.respondentId]: {
        ...response,
        // Анонимная анкета не хранит имени, даже если клиент его прислал.
        signature: config.value.anonymous ? null : response.signature,
        receivedAt: Date.now(),
      },
    });
  }

  /**
   * Замечает ключ, который рассылает не этот мастер.
   *
   * @param payload - сырое объявление
   */
  function handleForeignAnnouncement(payload: unknown): void {
    const announcement = announcementSchema.safeParse(payload);

    if (!announcement.success || !keyPair) {
      return;
    }

    // Второй мастер мира читает те же настройки и объявляет тот же ключ.
    if (announcement.data.publicKey === keyPair.publicKey) {
      return;
    }

    const foreign = keyFingerprint(announcement.data.publicKey);

    if (foreignKeyFingerprint.value !== foreign) {
      foreignKeyFingerprint.value = foreign;

      api.notifications.warning(
        'Красные линии: чужой ключ',
        `Кто-то в мире рассылает ключ ${foreign} от имени мастера. Попросите игроков сверить отпечаток ${fingerprint.value}.`,
      );
    }
  }

  /** Загружает ключ, настройки и ответы, затем объявляет анкету. */
  async function initialize(): Promise<void> {
    try {
      const storedKeyPair = await readSetting(
        api,
        SETTINGS_KEYS.keyPair,
        masterKeyPairSchema,
      );

      keyPair = storedKeyPair ?? generateMasterKeyPair();

      if (!storedKeyPair) {
        await api.settings.set(MODULE_ID, SETTINGS_KEYS.keyPair, keyPair);
      }

      fingerprint.value = keyFingerprint(keyPair.publicKey);

      config.value =
        (await readSetting(api, SETTINGS_KEYS.config, questionnaireConfigSchema))
        ?? DEFAULT_CONFIG;

      responses.value =
        (await readSetting(api, SETTINGS_KEYS.responses, storedResponsesSchema))
        ?? {};

      isReady.value = true;
      announce();
      collect();
    } catch (error) {
      errorMessage.value = `Не удалось загрузить анкету: ${String(error)}`;
    }
  }

  /**
   * Меняет настройки анкеты и объявляет их игрокам.
   *
   * @param nextConfig - новые настройки
   */
  async function updateConfig(nextConfig: QuestionnaireConfig): Promise<void> {
    const becameAnonymous = nextConfig.anonymous && !config.value.anonymous;

    config.value = nextConfig;

    try {
      await api.settings.set(MODULE_ID, SETTINGS_KEYS.config, nextConfig);
    } catch (error) {
      errorMessage.value = `Не удалось сохранить настройки: ${String(error)}`;
    }

    if (becameAnonymous) {
      await saveResponses(stripSignatures(responses.value));
    }

    announce();
  }

  /** Новый ключ и пустые ответы. */
  async function restart(): Promise<void> {
    keyPair = generateMasterKeyPair();
    fingerprint.value = keyFingerprint(keyPair.publicKey);
    foreignKeyFingerprint.value = null;

    try {
      await api.settings.set(MODULE_ID, SETTINGS_KEYS.keyPair, keyPair);
    } catch (error) {
      errorMessage.value = `Не удалось сохранить новый ключ: ${String(error)}`;
    }

    await saveResponses({});
    announce();
  }

  api.socket.on(MODULE_ID, SOCKET_EVENTS.hello, announce);
  api.socket.on(MODULE_ID, SOCKET_EVENTS.announce, handleForeignAnnouncement);

  api.socket.on(MODULE_ID, SOCKET_EVENTS.sealed, (payload) => {
    void handleSealed(payload);
  });

  void initialize();

  return {
    isReady,
    errorMessage,
    config,
    responses,
    fingerprint,
    foreignKeyFingerprint,
    updateConfig,
    restart,
  };
}
