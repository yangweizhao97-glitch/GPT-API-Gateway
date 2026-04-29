import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function sha256(input: string) {
  return createHash('sha256').update(input).digest('hex');
}

export function secureCompare(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function randomSecret(prefix = '') {
  return `${prefix}${randomBytes(24).toString('base64url')}`;
}

function aesKey(secret: string) {
  return createHash('sha256').update(secret).digest();
}

export function encryptSecret(plain: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', aesKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(cipherText: string, secret: string) {
  const [ivRaw, tagRaw, encryptedRaw] = cipherText.split('.');
  const decipher = createDecipheriv('aes-256-gcm', aesKey(secret), Buffer.from(ivRaw, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedRaw, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export function previewSecret(secret: string) {
  return `${secret.slice(0, 12)}****${secret.slice(-6)}`;
}

