/**
 * Шифрование анкет ключом мастера.
 *
 * Схема — «запечатанный конверт»: мастер держит постоянную пару X25519,
 * отправитель на каждое сообщение создаёт одноразовую пару, общий секрет
 * проходит через HKDF-SHA256, текст шифруется XChaCha20-Poly1305. Открыть
 * конверт может только владелец закрытого ключа мастера; остальные клиенты
 * мира, которым сервер тоже пересылает событие, видят только шифротекст.
 *
 * Берём `@noble/*`, а не WebCrypto: `crypto.subtle` есть лишь в защищённом
 * контексте (HTTPS или localhost), а игроки подключаются и по адресу в
 * локальной сети без HTTPS. `crypto.getRandomValues` доступен везде.
 *
 * @module model/crypto
 */

import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { x25519 } from '@noble/curves/ed25519';
import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha2';

import type { Envelope, MasterKeyPair } from './schemas';

import { PROTOCOL_VERSION } from './schemas';

/** Контекст HKDF: привязывает ключ к модулю и версии протокола */
const HKDF_INFO = new TextEncoder().encode('vttg-red-lines/v1');

/** Длина ключа шифра, байт */
const CIPHER_KEY_LENGTH = 32;

/** Длина одноразового номера XChaCha20, байт */
const NONCE_LENGTH = 24;

/** Сколько байт хэша показывать в отпечатке ключа */
const FINGERPRINT_BYTES = 4;

/**
 * Переводит байты в base64.
 *
 * @param bytes - байты
 * @returns строка base64
 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

/**
 * Переводит base64 в байты.
 *
 * @param encoded - строка base64
 * @returns байты
 * @throws если строка не base64
 */
export function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

/**
 * Создаёт постоянную ключевую пару мастера.
 *
 * @returns пара ключей в base64
 */
export function generateMasterKeyPair(): MasterKeyPair {
  const secretKey = x25519.utils.randomPrivateKey();

  return {
    secretKey: bytesToBase64(secretKey),
    publicKey: bytesToBase64(x25519.getPublicKey(secretKey)),
  };
}

/**
 * Выводит ключ шифра из общего секрета.
 *
 * Соль связывает ключ с обоими открытыми ключами, чтобы конверт нельзя было
 * переадресовать другому получателю.
 *
 * @param sharedSecret - результат X25519
 * @param ephemeralPublicKey - одноразовый открытый ключ отправителя
 * @param recipientPublicKey - открытый ключ мастера
 * @returns ключ XChaCha20-Poly1305
 */
function deriveCipherKey(
  sharedSecret: Uint8Array,
  ephemeralPublicKey: Uint8Array,
  recipientPublicKey: Uint8Array,
): Uint8Array {
  const salt = new Uint8Array(
    ephemeralPublicKey.length + recipientPublicKey.length,
  );

  salt.set(ephemeralPublicKey, 0);
  salt.set(recipientPublicKey, ephemeralPublicKey.length);

  return hkdf(sha256, sharedSecret, salt, HKDF_INFO, CIPHER_KEY_LENGTH);
}

/**
 * Запечатывает текст для мастера.
 *
 * @param plaintext - текст сообщения
 * @param recipientPublicKey - открытый ключ мастера в base64
 * @returns конверт, который можно рассылать всем
 */
export function sealForMaster(
  plaintext: string,
  recipientPublicKey: string,
): Envelope {
  const recipientKeyBytes = base64ToBytes(recipientPublicKey);
  const ephemeralSecret = x25519.utils.randomPrivateKey();
  const ephemeralPublic = x25519.getPublicKey(ephemeralSecret);
  const sharedSecret = x25519.getSharedSecret(ephemeralSecret, recipientKeyBytes);
  const cipherKey = deriveCipherKey(sharedSecret, ephemeralPublic, recipientKeyBytes);
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_LENGTH));

  const ciphertext = xchacha20poly1305(cipherKey, nonce).encrypt(
    new TextEncoder().encode(plaintext),
  );

  return {
    protocol: PROTOCOL_VERSION,
    recipientKey: recipientPublicKey,
    ephemeralKey: bytesToBase64(ephemeralPublic),
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(ciphertext),
  };
}

/**
 * Открывает конверт закрытым ключом мастера.
 *
 * @param envelope - конверт игрока
 * @param keyPair - ключевая пара мастера
 * @returns текст сообщения или `null`, если конверт не для этого ключа,
 *   подделан или повреждён
 */
export function openAsMaster(
  envelope: Envelope,
  keyPair: MasterKeyPair,
): string | null {
  if (envelope.recipientKey !== keyPair.publicKey) {
    return null;
  }

  try {
    const recipientKeyBytes = base64ToBytes(keyPair.publicKey);
    const ephemeralPublic = base64ToBytes(envelope.ephemeralKey);

    const sharedSecret = x25519.getSharedSecret(
      base64ToBytes(keyPair.secretKey),
      ephemeralPublic,
    );

    const cipherKey = deriveCipherKey(sharedSecret, ephemeralPublic, recipientKeyBytes);

    const plaintext = xchacha20poly1305(
      cipherKey,
      base64ToBytes(envelope.nonce),
    ).decrypt(base64ToBytes(envelope.ciphertext));

    return new TextDecoder().decode(plaintext);
  } catch {
    // Чужой, подделанный или битый конверт — не повод ронять модуль.
    return null;
  }
}

/**
 * Короткий отпечаток открытого ключа для сверки вслух.
 *
 * Мастер и игроки видят его в своих окнах: совпал — анкета уходит именно
 * мастеру, а не тому, кто подсунул свой ключ.
 *
 * @param publicKey - открытый ключ в base64
 * @returns отпечаток вида `A1B2-C3D4`
 */
export function keyFingerprint(publicKey: string): string {
  const digest = sha256(base64ToBytes(publicKey)).slice(0, FINGERPRINT_BYTES);

  const hex = Array.from(digest, (byte) =>
    byte.toString(16).padStart(2, '0'),
  )
    .join('')
    .toUpperCase();

  return `${hex.slice(0, 4)}-${hex.slice(4)}`;
}

/**
 * Случайный идентификатор анкеты.
 *
 * @returns 16 случайных байт в hex
 */
export function generateRespondentId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
