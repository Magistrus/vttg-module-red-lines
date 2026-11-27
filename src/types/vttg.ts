/**
 * Типы хостового API VTTG, которыми пользуется модуль.
 *
 * Хост не публикует пакет с типами для авторов модулей, поэтому здесь описана
 * ровно та часть `ClientModuleAPI`, которую модуль действительно вызывает.
 * При расхождении верить документации хоста, а не этому файлу.
 *
 * @module types/vttg
 */

import type { Component } from 'vue';

/** Актёр в том виде, в каком его отдаёт хост (нейтральная часть) */
export interface VttgActor {
  /** Идентификатор актёра */
  id: string;
  /** Имя актёра */
  name: string;
  /** Пользователи, управляющие актёром */
  ownerIds?: readonly string[];
}

/** Часть `ClientModuleAPI`, которой пользуется модуль */
export interface VttgModuleApi {
  /** Хуки жизненного цикла */
  hooks: {
    /** Подписка на событие; возвращает id подписки */
    on: (event: 'ready' | 'world:closed', handler: () => void) => number;
    /** Снять подписку */
    off: (hookId: number) => void;
  };

  /** Сцена и мир: чтение */
  scene: {
    /** Является ли текущий пользователь мастером */
    isGM: () => boolean;
    /** ID текущего пользователя (null — не авторизован) */
    getLoggedUserId: () => string | null;
    /** Все актёры мира */
    getAllActors: () => ReadonlyArray<VttgActor>;
  };

  /** Обмен событиями между клиентами мира; 🔒 `socket` */
  socket: {
    /** Отправить событие всем остальным клиентам */
    emit: (moduleId: string, eventName: string, payload?: unknown) => void;
    /** Подписаться на событие от других клиентов */
    on: (
      moduleId: string,
      eventName: string,
      handler: (payload: unknown) => void,
    ) => void;
    /** Отписаться от всех событий модуля */
    offAll: (moduleId: string) => void;
  };

  /** Настройки модуля в мире; читать и писать может только мастер; 🔒 `settings` */
  settings: {
    /** Читает значение настройки */
    get: (moduleId: string, key: string) => Promise<unknown>;
    /** Сохраняет значение настройки */
    set: (moduleId: string, key: string, value: unknown) => Promise<void>;
    /** Удаляет значение настройки */
    delete: (moduleId: string, key: string) => Promise<void>;
  };

  /** Модальные окна модуля; 🔒 `modals` */
  modals: {
    /** Открывает окно; возвращает его ID */
    open: (options: {
      moduleId: string;
      component: Component;
      title?: string;
      props?: Record<string, unknown>;
    }) => string;
    /** Закрывает окно по ID */
    close: (modalId: string) => void;
    /** Закрывает все окна модуля */
    closeAll: (moduleId: string) => void;
  };

  /** Тост-уведомления; 🔒 `notifications` */
  notifications: {
    /** Информационное уведомление */
    info: (title: string, description?: string) => void;
    /** Предупреждение */
    warning: (title: string, description?: string) => void;
    /** Ошибка */
    error: (title: string, description?: string) => void;
    /** Успех */
    success: (title: string, description?: string) => void;
  };

  /** UI-расширения (слоты хоста) */
  extensions: {
    /** Регистрирует компонент в слоте */
    register: (registration: {
      moduleId: string;
      slotName: string;
      component: Component;
      order?: number;
      label?: string;
    }) => void;
    /** Снимает регистрацию компонента */
    unregister: (moduleId: string, slotName: string) => void;
  };
}

declare global {
  /** Точка регистрации модулей, которую создаёт хост */
  // eslint-disable-next-line vars-on-top, no-var
  var VTTModules: {
    /** Регистрирует модуль по его ID */
    register: (
      moduleId: string,
      initFn: (api: VttgModuleApi) => void | Promise<void>,
    ) => void;
  };
}
