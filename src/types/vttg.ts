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

/** Кому доставить событие сокета: мастерам или участникам по id */
export interface VttgSocketEmitOptions {
  /** `gm` — только мастерам; массив — участникам по id; без поля — всем, кроме себя */
  to?: 'gm' | readonly string[];
}

/**
 * Часть API модуля версии 2 (`apiVersion: 2` в module.json), которой
 * пользуется модуль. id модуля в вызовы подставляет хост, а всё, что модуль
 * поставил (подписки сокета, окна, кнопку в тулбаре), хост снимает сам при
 * выгрузке модуля.
 */
export interface VttgModuleApi {
  /** ID модуля, которому выдан API */
  readonly moduleId: string;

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
    /** Отправить событие: по умолчанию всем, кроме себя */
    emit: (eventName: string, payload?: unknown, options?: VttgSocketEmitOptions) => void;
    /** Подписаться на событие от других клиентов; возвращает отписку */
    on: (eventName: string, handler: (payload: unknown) => void) => () => void;
    /** Отписаться от всех событий модуля */
    offAll: () => void;
  };

  /** Хранилище мастера «ключ → JSON» в мире; читать и писать может только мастер; 🔒 `settings` */
  storage: {
    /** Читает значение */
    get: (key: string) => Promise<unknown>;
    /** Сохраняет значение */
    set: (key: string, value: unknown) => Promise<void>;
    /** Удаляет значение */
    delete: (key: string) => Promise<void>;
  };

  /** Модальные окна модуля; 🔒 `modals` */
  modals: {
    /** Открывает окно; возвращает его ID */
    open: (options: {
      component: Component;
      title?: string;
      props?: Record<string, unknown>;
    }) => string;
    /** Закрывает своё окно по ID */
    close: (modalId: string) => void;
    /** Закрывает все окна модуля */
    closeAll: () => void;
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
      slotName: string;
      component: Component;
      order?: number;
      label?: string;
    }) => void;
    /** Снимает регистрацию компонента */
    unregister: (slotName: string) => void;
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
