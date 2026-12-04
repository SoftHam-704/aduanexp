/**
 * npx tsx src/modules/fiscal/cce-direta.check.ts [evento-real.xml]
 * Sem argumento: assina com uma chave descartável. Com um XML de CC-e já assinado por outro emissor
 * (ex.: o da ACBr), prova a canonicalização: mesmo digest e assinatura dele válida sobre o nosso SignedInfo.
 */
import { generateKeyPairSync, createVerify, X509Certificate } from 'crypto';
import { readFileSync } from 'fs';
import assert from 'assert';
import { montarInfEvento, digestInfEvento, signedInfoCanonico, montarEventoAssinado, montarEnvelope, CceDireta } from './cce-direta';

const base: CceDireta = { chave: '5'.repeat(44), correcao: 'Peso líquido correto: 10 <kg> & mais', sequencia: 1, dhEvento: '2026-01-02T03:04:05-04:00', tpAmb: 2 };
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });

const xml = montarEventoAssinado(base, privateKey, 'CERT');
const inf = montarInfEvento(base);
const si = signedInfoCanonico(inf.id, digestInfEvento(inf.xml));
const sig = xml.match(/<SignatureValue>(.*?)<\/SignatureValue>/)![1];
assert(createVerify('RSA-SHA1').update(si, 'utf8').verify(publicKey, sig, 'base64'), 'assinatura não confere');
assert(xml.includes('&lt;kg&gt; &amp; mais'), 'texto não escapado');
assert(montarEnvelope(xml, '1').includes('<idLote>1</idLote><evento '), 'envelope');
assert.throws(() => montarInfEvento({ ...base, correcao: 'curta' }));
assert.throws(() => montarInfEvento({ ...base, sequencia: 21 }));
assert.throws(() => montarInfEvento({ ...base, chave: '123' }));
console.log('✓ montagem e assinatura com chave descartável');

const arquivo = process.argv[2];
if (arquivo) {
  const doc = readFileSync(arquivo, 'utf8');
  const pega = (tag: string) => doc.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))![1];
  const real = montarInfEvento({ chave: pega('chNFe'), correcao: pega('xCorrecao'), sequencia: Number(pega('nSeqEvento')), dhEvento: pega('dhEvento'), tpAmb: Number(pega('tpAmb')) as 1 | 2 });
  assert.strictEqual(real.xml, doc.match(/<infEvento Id=[\s\S]*?<\/infEvento>/)![0], 'infEvento difere do real');
  assert.strictEqual(digestInfEvento(real.xml), pega('DigestValue'), 'digest difere do real');
  const cert = new X509Certificate(Buffer.from(pega('X509Certificate'), 'base64'));
  assert(createVerify('RSA-SHA1').update(signedInfoCanonico(real.id, pega('DigestValue')), 'utf8').verify(cert.publicKey, pega('SignatureValue'), 'base64'), 'assinatura real não confere sobre o nosso SignedInfo');
  console.log('✓ XML real reproduzido: infEvento idêntico, mesmo digest, assinatura válida');
}
