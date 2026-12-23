import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { encryptBankAccountNumber, decryptBankAccountNumber } from '../modules/finance/bank-account-crypto.mjs';

test('bank details round trip with a canonical 32-byte key and stay encrypted', () => {
  const old = process.env.BANK_ACCOUNT_ENCRYPTION_KEY;
  try {
    process.env.BANK_ACCOUNT_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    const encrypted = encryptBankAccountNumber('123456789012');
    assert.ok(!encrypted.includes('123456789012'));
    assert.equal(decryptBankAccountNumber(encrypted), '123456789012');
    const second = encryptBankAccountNumber('123456789012');
    assert.notEqual(second, encrypted);
  } finally {
    if (old === undefined) delete process.env.BANK_ACCOUNT_ENCRYPTION_KEY;
    else process.env.BANK_ACCOUNT_ENCRYPTION_KEY = old;
  }
});

test('missing and malformed bank keys are rejected', () => {
  const old = process.env.BANK_ACCOUNT_ENCRYPTION_KEY;
  try {
    delete process.env.BANK_ACCOUNT_ENCRYPTION_KEY;
    assert.throws(() => encryptBankAccountNumber('1234'), /missing/);
    for (const key of ['not-base64', Buffer.alloc(16).toString('base64'), Buffer.alloc(32).toString('base64').replace(/=$/, '')]) {
      process.env.BANK_ACCOUNT_ENCRYPTION_KEY = key;
      assert.throws(() => encryptBankAccountNumber('1234'), /canonical standard Base64/);
    }
  } finally {
    if (old === undefined) delete process.env.BANK_ACCOUNT_ENCRYPTION_KEY;
    else process.env.BANK_ACCOUNT_ENCRYPTION_KEY = old;
  }
});
