/**
 * Константы модуля: идентификаторы, события сокета, ключи хранилищ.
 *
 * @module model/constants
 */

/** ID модуля — должен совпадать с `id` в module.json */
export const MODULE_ID = 'red-lines';

/** События сокета модуля */
export const SOCKET_EVENTS = {
  /** Мастер → все: открытый ключ, режим и темы анкеты */
  announce: 'announce',
  /** Игрок → мастерам: «я вошёл, пришлите ключ» */
  hello: 'hello',
  /** Мастер → все: «пришлите ваши анкеты заново» */
  collect: 'collect',
  /** Игрок → мастерам: зашифрованная анкета или её отзыв */
  sealed: 'sealed',
} as const;

/** Ключи хранилища модуля в мире (`api.storage`, его читает и пишет только мастер) */
export const SETTINGS_KEYS = {
  config: 'config',
  keyPair: 'key-pair',
  responses: 'responses',
} as const;

/** Ключи хранилища браузера игрока */
export const LOCAL_STORAGE_KEYS = {
  /** Черновик анкеты: общий для всех миров — границы человека от мира не зависят */
  draft: 'red-lines:draft',
  /** Состояние отправки в мире; к ключу дописывается отпечаток ключа мастера */
  submissionPrefix: 'red-lines:submission:',
} as const;

/** Порядок кнопки в тулбаре: после встроенных инструментов сцены */
export const TOOLBAR_ORDER = 62;

/** Заголовок окна анкеты игрока */
export const PLAYER_MODAL_TITLE = 'Красные линии';

/** Заголовок окна мастера */
export const MASTER_MODAL_TITLE = 'Красные линии: ответы игроков';

/** Подписи ответов */
export const ANSWER_LABELS = {
  yes: 'Да',
  maybe: 'Возможно',
  no: 'Нет',
} as const;

/** Пояснения ответов для игрока */
export const ANSWER_HINTS = {
  yes: 'можно в кадре и с подробностями',
  maybe: 'только за кадром, без деталей',
  no: 'этой темы в игре быть не должно',
} as const;

/** Подписи итогов по теме для мастера */
export const VERDICT_LABELS = {
  line: 'Линия',
  veil: 'Вуаль',
  allowed: 'Можно',
  unanswered: 'Нет ответов',
} as const;
