/**
 * Темы анкеты по умолчанию.
 *
 * `id` темы — часть сохранённых ответов: поменять его значит потерять ответы
 * на эту тему во всех мирах. Подпись менять можно свободно.
 *
 * @module model/topics
 */

/** Раздел анкеты */
export interface TopicCategory {
  /** Ключ раздела */
  id: string;
  /** Название раздела */
  label: string;
}

/** Тема, на которую игрок отвечает «Да / Возможно / Нет» */
export interface Topic {
  /** Постоянный ключ темы */
  id: string;
  /** Формулировка темы */
  label: string;
  /** Ключ раздела */
  categoryId: string;
}

/** Ключ раздела, куда попадают темы, добавленные мастером */
export const CUSTOM_CATEGORY_ID = 'custom';

/** Разделы анкеты в порядке показа */
export const TOPIC_CATEGORIES: readonly TopicCategory[] = [
  { id: 'violence', label: 'Насилие и смерть' },
  { id: 'horror', label: 'Ужасы и страхи' },
  { id: 'intimacy', label: 'Отношения и близость' },
  { id: 'society', label: 'Общество' },
  { id: 'health', label: 'Психика и здоровье' },
  { id: 'table', label: 'Конфликты за столом' },
  { id: CUSTOM_CATEGORY_ID, label: 'Темы мастера' },
];

/** Темы анкеты по умолчанию */
export const DEFAULT_TOPICS: readonly Topic[] = [
  { id: 'gore', label: 'Кровь и ранения, описанные подробно', categoryId: 'violence' },
  { id: 'mutilation', label: 'Увечья, потеря конечностей', categoryId: 'violence' },
  { id: 'torture', label: 'Пытки', categoryId: 'violence' },
  { id: 'pc-death', label: 'Гибель персонажей игроков', categoryId: 'violence' },
  { id: 'loved-ones-death', label: 'Гибель близких персонажа: семьи, друзей', categoryId: 'violence' },
  { id: 'violence-children', label: 'Насилие над детьми', categoryId: 'violence' },
  { id: 'animal-cruelty', label: 'Жестокость к животным', categoryId: 'violence' },
  { id: 'massacre', label: 'Массовые убийства, резня мирных жителей', categoryId: 'violence' },
  { id: 'self-harm', label: 'Самоубийство и самоповреждение', categoryId: 'violence' },

  { id: 'body-horror', label: 'Телесный хоррор: мутации, разложение, паразиты в теле', categoryId: 'horror' },
  { id: 'insects', label: 'Пауки, насекомые, черви', categoryId: 'horror' },
  { id: 'snakes', label: 'Змеи', categoryId: 'horror' },
  { id: 'drowning', label: 'Утопление и удушье', categoryId: 'horror' },
  { id: 'confinement', label: 'Замкнутое пространство, погребение заживо', categoryId: 'horror' },
  { id: 'corpses', label: 'Трупы, нежить, осквернение могил', categoryId: 'horror' },
  { id: 'mind-control', label: 'Контроль разума, одержимость, потеря власти над своим телом', categoryId: 'horror' },
  { id: 'madness', label: 'Безумие персонажа', categoryId: 'horror' },

  { id: 'romance-pc', label: 'Романтика между персонажами игроков', categoryId: 'intimacy' },
  { id: 'romance-npc', label: 'Романтика с NPC', categoryId: 'intimacy' },
  { id: 'explicit', label: 'Откровенные сцены', categoryId: 'intimacy' },
  { id: 'sexual-violence', label: 'Сексуальное насилие', categoryId: 'intimacy' },
  { id: 'infidelity', label: 'Измена и предательство в отношениях', categoryId: 'intimacy' },

  { id: 'racism', label: 'Расизм и дискриминация', categoryId: 'society' },
  { id: 'slavery', label: 'Рабство', categoryId: 'society' },
  { id: 'fanaticism', label: 'Религиозный фанатизм, преследование веры', categoryId: 'society' },
  { id: 'gender-oppression', label: 'Притеснение по полу и ориентации', categoryId: 'society' },
  { id: 'domestic-abuse', label: 'Домашнее насилие', categoryId: 'society' },
  { id: 'poverty', label: 'Нищета и голод', categoryId: 'society' },

  { id: 'mental-illness', label: 'Психические расстройства', categoryId: 'health' },
  { id: 'addiction', label: 'Зависимости: алкоголь, наркотики, магические зелья', categoryId: 'health' },
  { id: 'disease', label: 'Болезни и эпидемии', categoryId: 'health' },
  { id: 'grief', label: 'Горе и утрата', categoryId: 'health' },
  { id: 'pregnancy', label: 'Беременность, роды, потеря ребёнка', categoryId: 'health' },

  { id: 'pvp', label: 'Персонаж против персонажа (PvP)', categoryId: 'table' },
  { id: 'party-theft', label: 'Кража у других персонажей', categoryId: 'table' },
  { id: 'traitor', label: 'Персонаж-предатель в группе', categoryId: 'table' },
  { id: 'forced-actions', label: 'Чары, которые заставляют персонажа действовать против воли игрока', categoryId: 'table' },
  { id: 'permanent-loss', label: 'Безвозвратная потеря персонажа или ценного предмета', categoryId: 'table' },
];
