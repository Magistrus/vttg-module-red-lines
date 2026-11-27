/**
 * Хранилище браузера игрока: черновик анкеты и состояние отправки.
 *
 * Сервер мира хранить анкету игрока не умеет (настройки модуля пишет только
 * мастер), поэтому отправленная анкета живёт у игрока и уходит мастеру заново,
 * когда тот входит в мир. Хранилище браузера может быть недоступно (приватное
 * окно, запрет сайта) — тогда модуль работает без него.
 *
 * @module model/playerStorage
 */

import type { QuestionnaireDraft } from './schemas';

import { z } from 'zod';

import { LOCAL_STORAGE_KEYS } from './constants';
import { EMPTY_DRAFT } from './questionnaire';
import { questionnaireDraftSchema, SIGNATURE_MAX_LENGTH } from './schemas';

/** Черновик игрока: анкета и подпись */
const storedDraftSchema = z.object({
  draft: questionnaireDraftSchema,
  signature: z.string().max(SIGNATURE_MAX_LENGTH),
});

/** Черновик игрока: анкета и подпись */
export type StoredDraft = z.infer<typeof storedDraftSchema>;

/** Состояние отправки анкеты в мире с конкретным ключом мастера */
const submissionSchema = z.object({
  /** Случайный номер анкеты: по нему мастер заменяет прежнюю анкету новой */
  respondentId: z.string().min(1).max(64),
  /** Отправлена ли анкета и пересылать ли её мастеру при его входе */
  submitted: z.boolean(),
  /** Была ли анкета отправлена без подписи */
  submittedAnonymously: z.boolean(),
});

/** Состояние отправки анкеты в мире */
export type Submission = z.infer<typeof submissionSchema>;

/**
 * Читает и проверяет значение из хранилища браузера.
 *
 * @param key - ключ хранилища
 * @param schema - схема значения
 * @returns значение или `null`, если его нет, оно битое или хранилище закрыто
 */
function readLocal<Value>(key: string, schema: z.ZodType<Value>): Value | null {
  try {
    const raw = localStorage.getItem(key);

    if (raw === null) {
      return null;
    }

    const parsed = schema.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Пишет значение в хранилище браузера; молча пропускает, если оно закрыто.
 *
 * @param key - ключ хранилища
 * @param value - значение
 */
function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Хранилище закрыто — анкета проживёт до перезагрузки страницы.
  }
}

/**
 * Черновик анкеты игрока.
 *
 * @returns сохранённый черновик или пустой
 */
export function loadDraft(): StoredDraft {
  return (
    readLocal(LOCAL_STORAGE_KEYS.draft, storedDraftSchema) ?? {
      draft: EMPTY_DRAFT,
      signature: '',
    }
  );
}

/**
 * Сохраняет черновик анкеты игрока.
 *
 * @param storedDraft - черновик
 */
export function saveDraft(storedDraft: StoredDraft): void {
  writeLocal(LOCAL_STORAGE_KEYS.draft, storedDraft);
}

/**
 * Состояние отправки в мире с данным ключом мастера.
 *
 * @param fingerprint - отпечаток ключа мастера
 * @returns состояние или `null`, если анкета в этот мир не отправлялась
 */
export function loadSubmission(fingerprint: string): Submission | null {
  return readLocal(
    `${LOCAL_STORAGE_KEYS.submissionPrefix}${fingerprint}`,
    submissionSchema,
  );
}

/**
 * Сохраняет состояние отправки.
 *
 * @param fingerprint - отпечаток ключа мастера
 * @param submission - состояние
 */
export function saveSubmission(
  fingerprint: string,
  submission: Submission,
): void {
  writeLocal(`${LOCAL_STORAGE_KEYS.submissionPrefix}${fingerprint}`, submission);
}

/**
 * Черновик, приведённый к темам анкеты: ответы на убранные темы не уходят.
 *
 * @param draft - черновик игрока
 * @param topicIds - ключи тем текущей анкеты
 * @returns черновик только с ответами на текущие темы
 */
export function draftForTopics(
  draft: QuestionnaireDraft,
  topicIds: ReadonlySet<string>,
): QuestionnaireDraft {
  return {
    ...draft,
    answers: Object.fromEntries(
      Object.entries(draft.answers).filter(([topicId]) => topicIds.has(topicId)),
    ),
  };
}
