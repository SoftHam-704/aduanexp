/**
 * Verificação runnable (sem framework de teste) do crypto.ts — Fase B da DU-E.
 * Rodar: npx tsx src/shared/utils/crypto.check.ts
 * Exit 0 = tudo passou. Exit 1 = imprime o que falhou.
 */
import { encryptSecret, decryptSecret } from './crypto';

const falhas: string[] = [];

function check(nome: string, ok: boolean, detalhe?: string) {
  if (!ok) falhas.push(`${nome}${detalhe ? ` — ${detalhe}` : ''}`);
}

// 1) round-trip básico
const original = 'Senha@123';
const cifrado = encryptSecret(original);
let decifrado = '';
try {
  decifrado = decryptSecret(cifrado);
} catch (e: any) {
  falhas.push(`round-trip lançou inesperadamente: ${e?.message}`);
}
check('round-trip decryptSecret(encryptSecret(x)) === x', decifrado === original, `obtido="${decifrado}"`);

// 2) formato "iv:tag:cipher" — 3 partes, cada uma base64 não-vazia
const partes = cifrado.split(':');
check('formato tem exatamente 3 partes', partes.length === 3, `obtido ${partes.length} parte(s)`);
check('todas as partes são não-vazias', partes.every((p) => p.length > 0));

// 3) adulterar o cipher (última parte) deve lançar (autenticidade GCM)
{
  const [iv, tag, cipherText] = partes;
  const bytes = Buffer.from(cipherText, 'base64');
  bytes[0] = bytes[0] ^ 0xff; // flip de bits
  const adulteradoCipher = `${iv}:${tag}:${bytes.toString('base64')}`;
  let lancou = false;
  try {
    decryptSecret(adulteradoCipher);
  } catch {
    lancou = true;
  }
  check('cipher adulterado faz decryptSecret lançar', lancou);
}

// 4) adulterar a tag deve lançar (autenticidade GCM)
{
  const [iv, tag, cipherText] = partes;
  const bytes = Buffer.from(tag, 'base64');
  bytes[0] = bytes[0] ^ 0xff;
  const adulteradoTag = `${iv}:${bytes.toString('base64')}:${cipherText}`;
  let lancou = false;
  try {
    decryptSecret(adulteradoTag);
  } catch {
    lancou = true;
  }
  check('tag adulterada faz decryptSecret lançar', lancou);
}

// 5) sanity: duas cifragens da mesma senha usam iv diferente (nunca reusar iv)
const cifrado2 = encryptSecret(original);
check('iv aleatório: duas cifragens da mesma senha produzem saídas diferentes', cifrado !== cifrado2);

if (falhas.length) {
  console.error('❌ crypto.check.ts FALHOU:');
  for (const f of falhas) console.error(`   → ${f}`);
  process.exit(1);
} else {
  console.log('✅ crypto.check.ts: todas as verificações passaram.');
  process.exit(0);
}
