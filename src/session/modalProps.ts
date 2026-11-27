/**
 * Пропсы окна модуля с сессией.
 *
 * @module session/modalProps
 */

import { markRaw } from 'vue';

/**
 * Готовит пропсы окна: сессия передаётся «сырой».
 *
 * Хост хранит открытые окна модулей в реактивном массиве, и всё, что лежит в
 * `props`, становится глубоким реактивным прокси. В таком прокси вложенные
 * `ref` разворачиваются: `session.draft` оказался бы самим объектом, а не
 * `ref`, и окно падало бы при отрисовке. `markRaw` оставляет сессию как есть —
 * её реактивность держат собственные `ref`.
 *
 * @param session - сторона мастера или игрока
 * @returns пропсы для `api.modals.open`
 */
export function sessionModalProps<Session extends object>(
  session: Session,
): { session: Session } {
  return { session: markRaw(session) };
}
