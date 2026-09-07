import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { env } from '../../config/env';

/**
 * Cifra segredos (ex.: senha do certificado A1) em repouso no banco do tenant.
 * AES-256-GCM com `node:crypto` puro (sem lib nova) — ver docs/DUE_BLUEPRINT.md §5.
 * Chave: 32 bytes derivados de env.CERT_SECRET_KEY via scrypt (salt fixo do projeto —
 * NÃO é o segredo; o segredo é a env). iv aleatório de 12 bytes a cada chamada
 * (GCM nunca reusa iv com a mesma chave). Formato de saída: "ivB64:tagB64:cipherB64".
 */

const ALGO = 'aes-256-gcm';
const IV_LEN = 12; // bytes — tamanho recomendado p/ GCM
const SALT = 'aduanexp-due-cert-v1'; // salt fixo do projeto (não secreto)

let cachedKey: Buffer | null = null;
function getKey(): Buffer {
  if (!cachedKey) cachedKey = scryptSync(env.CERT_SECRET_KEY, SALT, 32);
  return cachedKey;
}

/** Cifra `plain` → "ivB64:tagB64:cipherB64". */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, getKey(), iv);
  const cipherText = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${cipherText.toString('base64')}`;
}

/** Decifra o formato de `encryptSecret`. Lança se malformado ou se a autenticação GCM falhar (adulterado). */
export function decryptSecret(enc: string): string {
  const parts = enc.split(':');
  if (parts.length !== 3) throw new Error('decryptSecret: formato inválido (esperado iv:tag:cipher)');
  const [ivB64, tagB64, cipherB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const cipherText = Buffer.from(cipherB64, 'base64');
  const decipher = createDecipheriv(ALGO, getKey(), iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(cipherText), decipher.final()]);
  return plain.toString('utf8');
}
