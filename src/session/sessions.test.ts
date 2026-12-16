import type { VttgModuleApi } from '../types/vttg';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MODULE_ID, SOCKET_EVENTS } from '../model/constants';
import { createMasterSession } from './masterSession';
import { createPlayerSession } from './playerSession';

/** Обработчик события сокета */
type SocketHandler = (payload: unknown) => void;

/**
 * Мир для тестов: сервер пересылает событие адресатам (по умолчанию всем,
 * кроме отправителя) и не сообщает, кто отправил, — как настоящий сервер VTTG.
 */
class FakeWorld {
  /** Подписки клиентов: клиент → событие → обработчики */
  private readonly subscriptions = new Map<string, Map<string, SocketHandler[]>>();

  /** Кто из клиентов мастер: события `to: 'gm'` получают только они */
  private readonly masters = new Map<string, boolean>();

  /** Хранилище модуля, общее для мира (видно только мастеру) */
  readonly settings = new Map<string, unknown>();

  /** Всё, что прошло через сервер: так видит трафик любой участник */
  readonly traffic: unknown[] = [];

  /**
   * API хоста для одного клиента.
   *
   * @param clientId - имя клиента
   * @param options - роль и персонажи
   * @param options.isGM - мастер ли
   * @returns API
   */
  connect(clientId: string, options: { isGM: boolean }): VttgModuleApi {
    const handlers = new Map<string, SocketHandler[]>();

    this.subscriptions.set(clientId, handlers);

    /**
     * Отказ игроку в доступе к настройкам.
     *
     * @returns отклонённое обещание
     */
    const denied = (): Promise<never> => Promise.reject(new Error('Недостаточно прав'));

    const isMaster = options.isGM;

    this.masters.set(clientId, isMaster);

    return {
      moduleId: MODULE_ID,
      scene: {
        isGM: () => options.isGM,
        getLoggedUserId: () => clientId,
        getAllActors: () => [{ id: 'a', name: `Герой ${clientId}`, ownerIds: [clientId] }],
      },
      socket: {
        emit: (eventName, payload, emitOptions) => {
          this.traffic.push(payload);

          for (const [otherId, otherHandlers] of this.subscriptions) {
            if (otherId === clientId || !this.isAddressee(otherId, emitOptions?.to)) {
              continue;
            }

            for (const handler of otherHandlers.get(eventName) ?? []) {
              handler(payload);
            }
          }
        },
        on: (eventName, handler) => {
          handlers.set(eventName, [...(handlers.get(eventName) ?? []), handler]);

          return () => undefined;
        },
        offAll: () => handlers.clear(),
      },
      storage: isMaster
        ? {
            get: async (key) => this.settings.get(key),
            set: async (key, value) => {
              this.settings.set(key, structuredClone(value));
            },
            delete: async (key) => {
              this.settings.delete(key);
            },
          }
        : { get: denied, set: denied, delete: denied },
      modals: { open: () => 'modal', close: () => undefined, closeAll: () => undefined },
      notifications: {
        info: () => undefined,
        warning: vi.fn(),
        error: () => undefined,
        success: () => undefined,
      },
      extensions: { register: () => undefined, unregister: () => undefined },
    };
  }

  /**
   * Получает ли клиент событие с таким адресатом.
   *
   * @param clientId - получатель
   * @param target - адресат события
   * @returns доставлять ли
   */
  private isAddressee(clientId: string, target: 'gm' | readonly string[] | undefined): boolean {
    if (target === undefined) {
      return true;
    }

    return target === 'gm' ? this.masters.get(clientId) === true : target.includes(clientId);
  }

  /**
   * Отключает клиента.
   *
   * @param clientId - имя клиента
   */
  disconnect(clientId: string): void {
    this.subscriptions.delete(clientId);
  }
}

/** Ждёт, пока выполнятся асинхронные шаги сессий */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Хранилище браузера для node: у каждого «браузера» своё */
class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe('анкета от игрока до мастера', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage());
  });

  it('мастер получает анонимную анкету, другой игрок её не получает, сервер видит только шифротекст', async () => {
    const world = new FakeWorld();
    const master = createMasterSession(world.connect('gm', { isGM: true }));

    await settle();

    const anya = createPlayerSession(world.connect('anya', { isGM: false }));
    const boris = createPlayerSession(world.connect('boris', { isGM: false }));

    await settle();

    expect(anya.fingerprint.value).toBe(master.fingerprint.value);

    const peeked: unknown[] = [];

    world.connect('boris-console', { isGM: false }).socket.on(
      SOCKET_EVENTS.sealed,
      (payload) => peeked.push(payload),
    );

    anya.draft.value = { ...anya.draft.value, answers: { spiders: 'no', insects: 'no' }, ownLines: 'Клоуны' };
    anya.submit();
    await settle();

    const [stored] = Object.values(master.responses.value);

    expect(stored?.answers).toEqual({ insects: 'no' });
    expect(stored?.ownLines).toBe('Клоуны');
    expect(stored?.signature).toBeNull();
    // Анкета адресована только мастерам, а сервер видит лишь шифротекст.
    expect(peeked).toHaveLength(0);
    expect(world.traffic.length).toBeGreaterThan(0);
    expect(JSON.stringify(world.traffic)).not.toContain('Клоуны');
    expect(boris.submission.value).toBeNull();
  });

  it('подпись видна мастеру только в режиме с подписью', async () => {
    const world = new FakeWorld();
    const master = createMasterSession(world.connect('gm', { isGM: true }));

    await settle();
    await master.updateConfig({ ...master.config.value, anonymous: false });

    const anya = createPlayerSession(world.connect('anya', { isGM: false }));

    await settle();
    anya.submit();
    await settle();

    expect(Object.values(master.responses.value)[0]?.signature).toBe('Герой anya');

    await master.updateConfig({ ...master.config.value, anonymous: true });

    expect(Object.values(master.responses.value)[0]?.signature).toBeNull();
  });

  it('мастер, вошедший позже, получает анкету заново; отзыв её удаляет', async () => {
    const world = new FakeWorld();

    createMasterSession(world.connect('gm', { isGM: true }));
    await settle();

    const anya = createPlayerSession(world.connect('anya', { isGM: false }));

    await settle();
    anya.submit();
    await settle();

    world.settings.delete('responses');
    world.disconnect('gm');

    const returned = createMasterSession(world.connect('gm', { isGM: true }));

    await settle();
    await settle();

    expect(Object.keys(returned.responses.value)).toHaveLength(1);

    anya.withdraw();
    await settle();

    expect(returned.responses.value).toEqual({});
  });

  it('анонимная анкета не уходит с подписью без согласия', async () => {
    const world = new FakeWorld();
    const master = createMasterSession(world.connect('gm', { isGM: true }));

    await settle();

    const anya = createPlayerSession(world.connect('anya', { isGM: false }));

    await settle();
    anya.submit();
    await settle();

    await master.updateConfig({ ...master.config.value, anonymous: false });
    await settle();

    expect(anya.needsConsent.value).toBe(true);
    expect(Object.values(master.responses.value)[0]?.signature).toBeNull();
  });

  it('чужой ключ не принимается молча, мастер о нём узнаёт', async () => {
    const world = new FakeWorld();
    const masterApi = world.connect('gm', { isGM: true });
    const master = createMasterSession(masterApi);

    await settle();

    const anya = createPlayerSession(world.connect('anya', { isGM: false }));

    await settle();

    world.connect('mallory', { isGM: false }).socket.emit(SOCKET_EVENTS.announce, {
      protocol: 1,
      publicKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      anonymous: false,
      topics: [],
    });

    expect(anya.fingerprint.value).toBe(master.fingerprint.value);
    expect(anya.pendingAnnouncement.value).not.toBeNull();
    expect(master.foreignKeyFingerprint.value).not.toBeNull();
    expect(masterApi.notifications.warning).toHaveBeenCalled();
  });
});

describe('сессия в окне хоста', () => {
  it('реактивный массив окон хоста не разворачивает ref сессии', async () => {
    const { reactive, isRef } = await import('vue');
    const { sessionModalProps } = await import('./modalProps');

    vi.stubGlobal('localStorage', new MemoryStorage());

    const world = new FakeWorld();
    const session = createPlayerSession(world.connect('anya', { isGM: false }));

    // Так хост хранит открытые окна модулей.
    const hostModals = reactive([{ props: sessionModalProps(session) }]);
    const received = hostModals[0]!.props.session;

    expect(isRef(received.draft)).toBe(true);
    expect(isRef(received.fingerprint)).toBe(true);
  });
});

describe('анкета без мастера в сети', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage());
  });

  it('анкета ждёт мастера и уходит, когда он входит', async () => {
    const world = new FakeWorld();
    const anya = createPlayerSession(world.connect('anya', { isGM: false }));

    anya.draft.value = { ...anya.draft.value, answers: { pvp: 'no' } };
    anya.submit();

    expect(anya.isQueued.value).toBe(true);

    const master = createMasterSession(world.connect('gm', { isGM: true }));

    await settle();
    await settle();

    expect(anya.isQueued.value).toBe(false);
    expect(Object.values(master.responses.value)[0]?.answers).toEqual({ pvp: 'no' });
  });

  it('в режиме с подписью анкета из очереди ждёт согласия игрока', async () => {
    const world = new FakeWorld();

    world.settings.set('config', { anonymous: false, disabledTopicIds: [], customTopics: [] });

    const anya = createPlayerSession(world.connect('anya', { isGM: false }));

    anya.submit();

    const master = createMasterSession(world.connect('gm', { isGM: true }));

    await settle();
    await settle();

    expect(anya.needsConsent.value).toBe(true);
    expect(master.responses.value).toEqual({});

    anya.submit();
    await settle();

    expect(Object.values(master.responses.value)[0]?.signature).toBe('Герой anya');
  });
});
