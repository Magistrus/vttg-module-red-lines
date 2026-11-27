/**
 * Точка входа модуля «Красные линии».
 *
 * Мастеру модуль даёт окно с ответами и настройками, игроку — анкету. Обе
 * стороны создаются один раз на мир и живут, пока мир открыт, чтобы анкеты
 * принимались и при закрытом окне.
 *
 * @module main
 */

import type { VttgModuleApi } from './types/vttg';

import { defineComponent, h, markRaw } from 'vue';

import {
  MASTER_MODAL_TITLE,
  MODULE_ID,
  PLAYER_MODAL_TITLE,
  TOOLBAR_ORDER,
} from './model/constants';
import { createMasterSession } from './session/masterSession';
import { sessionModalProps } from './session/modalProps';
import { createPlayerSession } from './session/playerSession';
import MasterPanel from './ui/MasterPanel.vue';
import PlayerQuestionnaire from './ui/PlayerQuestionnaire.vue';
import ToolbarButton from './ui/ToolbarButton.vue';
import './ui/styles.css';

VTTModules.register(MODULE_ID, (api: VttgModuleApi) => {
  const isMaster = api.scene.isGM();

  const modal = isMaster
    ? {
        title: MASTER_MODAL_TITLE,
        component: markRaw(MasterPanel),
        props: sessionModalProps(createMasterSession(api)),
      }
    : {
        title: PLAYER_MODAL_TITLE,
        component: markRaw(PlayerQuestionnaire),
        props: sessionModalProps(createPlayerSession(api)),
      };

  /** ID открытого окна — чтобы не плодить копии по второму клику */
  let openedModalId: string | null = null;

  /** Открывает окно модуля. */
  function openModal(): void {
    if (openedModalId) {
      api.modals.close(openedModalId);
    }

    openedModalId = api.modals.open({ moduleId: MODULE_ID, ...modal });
  }

  // Обёртка нужна, чтобы прокинуть обработчик клика: слот отдаёт компоненту
  // только свой контекст, а слушателей не вешает.
  const toolbarEntry = defineComponent({
    name: 'RedLinesToolbarButton',
    // Всё, чего мы не объявили, иначе осело бы атрибутами на <button>.
    inheritAttrs: false,
    setup() {
      return () => h(ToolbarButton, { title: modal.title, onOpen: openModal });
    },
  });

  api.extensions.register({
    moduleId: MODULE_ID,
    slotName: 'toolbar:buttons',
    component: markRaw(toolbarEntry),
    order: TOOLBAR_ORDER,
    label: PLAYER_MODAL_TITLE,
  });

  const closedHookId = api.hooks.on('world:closed', () => {
    api.socket.offAll(MODULE_ID);
    api.modals.closeAll(MODULE_ID);
    api.hooks.off(closedHookId);
  });
});
