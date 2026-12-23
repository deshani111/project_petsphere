import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function encryptionKey() {
  const value = process.env.BANK_ACCOUNT_ENCRYPTION_KEY;
  if (!value) throw new Error('BANK_ACCOUNT_ENCRYPTION_KEY is missing. Set a stable canonical Base64-encoded 32-byte key before managing sitter bank details; preserve the original key if encrypted accounts already exist.');
  const key = Buffer.from(value, 'base64');
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value) || key.length !== 32 || key.toString('base64') !== value) {
    throw new Error('BANK_ACCOUNT_ENCRYPTION_KEY must be canonical standard Base64 encoding of exactly 32 bytes. Preserve the original key if encrypted accounts already exist.');
  }
  return key;
}

export function encryptBankAccountNumber(accountNumber) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(accountNumber, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptBankAccountNumber(payload) {
  const [version, ivText, tagText, encryptedText] = String(payload).split(':');
  if (version !== 'v1' || !ivText || !tagText || !encryptedText) throw new Error('Unsupported encrypted bank account format.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivText, 'base64'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64')), decipher.final()]).toString('utf8');
}
