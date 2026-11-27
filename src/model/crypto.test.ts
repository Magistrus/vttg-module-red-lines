import { describe, expect, it } from 'vitest';

import {
  generateMasterKeyPair,
  generateRespondentId,
  keyFingerprint,
  openAsMaster,
  sealForMaster,
} from './crypto';

describe('запечатанный конверт', () => {
  it('мастер открывает конверт, запечатанный его ключом', () => {
    const master = generateMasterKeyPair();
    const envelope = sealForMaster('{"секрет":"линия"}', master.publicKey);

    expect(openAsMaster(envelope, master)).toBe('{"секрет":"линия"}');
  });

  it('конверт не содержит открытого текста', () => {
    const master = generateMasterKeyPair();
    const envelope = sealForMaster('пауки', master.publicKey);

    expect(JSON.stringify(envelope)).not.toContain('пауки');
  });

  it('другой ключ конверт не открывает', () => {
    const master = generateMasterKeyPair();
    const impostor = generateMasterKeyPair();
    const envelope = sealForMaster('ответ', master.publicKey);

    expect(openAsMaster(envelope, impostor)).toBeNull();
    expect(
      openAsMaster({ ...envelope, recipientKey: impostor.publicKey }, impostor),
    ).toBeNull();
  });

  it('подделанный шифротекст отвергается', () => {
    const master = generateMasterKeyPair();
    const envelope = sealForMaster('ответ', master.publicKey);
    const tampered = `A${envelope.ciphertext.slice(1)}`;

    expect(openAsMaster({ ...envelope, ciphertext: tampered }, master)).toBeNull();
    expect(openAsMaster({ ...envelope, nonce: 'не base64!' }, master)).toBeNull();
  });

  it('каждый конверт уникален даже для одного текста', () => {
    const master = generateMasterKeyPair();

    expect(sealForMaster('ответ', master.publicKey).ciphertext).not.toBe(
      sealForMaster('ответ', master.publicKey).ciphertext,
    );
  });
});

describe('отпечаток и идентификаторы', () => {
  it('отпечаток стабилен и имеет вид XXXX-XXXX', () => {
    const master = generateMasterKeyPair();
    const fingerprint = keyFingerprint(master.publicKey);

    expect(fingerprint).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(keyFingerprint(master.publicKey)).toBe(fingerprint);
  });

  it('идентификатор анкеты случаен', () => {
    expect(generateRespondentId()).toMatch(/^[0-9a-f]{32}$/);
    expect(generateRespondentId()).not.toBe(generateRespondentId());
  });
});
