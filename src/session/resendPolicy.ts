/**
 * Правило повторной отправки анкеты, когда мастер просит прислать её снова.
 *
 * @module session/resendPolicy
 */

import type { Submission } from '../model/playerStorage';

/** Что сделать с отправленной анкетой по просьбе мастера */
export type ResendDecision =
  /** Переслать без подписи */
  | 'resend-anonymous'
  /** Переслать с подписью */
  | 'resend-signed'
  /** Не пересылать: анкету отправляли анонимно, а мастер включил подписи */
  | 'needs-consent'
  /** Нечего пересылать */
  | 'nothing';

/**
 * Решает, пересылать ли анкету мастеру без участия игрока.
 *
 * Анонимную анкету нельзя молча переслать с подписью: игрок отвечал,
 * рассчитывая на анонимность. Подписанную можно переслать без подписи —
 * так игрок только теряет имя в ответах, что безопасно.
 *
 * @param submission - состояние отправки в этом мире
 * @param anonymousNow - анонимна ли анкета сейчас
 * @returns решение
 */
export function decideResend(
  submission: Submission | null,
  anonymousNow: boolean,
): ResendDecision {
  if (!submission?.submitted) {
    return 'nothing';
  }

  if (anonymousNow) {
    return 'resend-anonymous';
  }

  return submission.submittedAnonymously ? 'needs-consent' : 'resend-signed';
}
