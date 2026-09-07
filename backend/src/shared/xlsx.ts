// Gerador mínimo de .xlsx (SpreadsheetML/OOXML) — SEM dependência externa.
//
// Por que escrito à mão: o projeto não tem lib de planilha e o deploy NÃO toca
// node_modules (instalar pacote exigiria intervenção manual no servidor, como já
// aconteceu com o nodemailer). Um .xlsx é só um ZIP com XMLs — dá para montar com
// `zlib` da stdlib. Escopo deliberadamente pequeno: uma aba, cabeçalho, células de
// texto e número. Nada de estilos, fórmulas ou datas.
//
// Usa inlineStr em vez de sharedStrings: uma parte a menos no pacote e nenhum
// índice para manter em sincronia.
//
// 05/08/2026 — ganhou UM estilo, e só um: casas decimais fixas (`decimais4`).
// Motivo: sem formato, o Excel exibe 57 onde o valor é 57,0000. Numa planilha
// conferida item a item pela SEFAZ, a quantidade precisa mostrar a precisão com
// que foi declarada — 4 casas, como o `numeric(15,4)` do banco. O escopo continua
// pequeno de propósito: nada de fontes, cores ou bordas.

import { deflateRawSync } from 'zlib';

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[ch] as string));
}

/** Nome de coluna A..Z, AA.. */
function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; ) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

export type Celula = string | number | null | undefined;

/** Monta o ZIP no formato mínimo que o Excel aceita (método STORE + DEFLATE). */
function zip(arquivos: { nome: string; dados: Buffer }[]): Buffer {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let offset = 0;

  for (const a of arquivos) {
    const nome = Buffer.from(a.nome, 'utf8');
    const comprimido = deflateRawSync(a.dados);
    const crc = crc32(a.dados);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);   // assinatura
    lh.writeUInt16LE(20, 4);           // versão necessária
    lh.writeUInt16LE(0, 6);            // flags
    lh.writeUInt16LE(8, 8);            // método = deflate
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0, 12);   // hora/data (fixas: build reproduzível)
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comprimido.length, 18);
    lh.writeUInt32LE(a.dados.length, 22);
    lh.writeUInt16LE(nome.length, 26);
    lh.writeUInt16LE(0, 28);
    locais.push(lh, nome, comprimido);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comprimido.length, 20);
    ch.writeUInt32LE(a.dados.length, 24);
    ch.writeUInt16LE(nome.length, 28);
    ch.writeUInt32LE(offset, 42);      // offset do cabeçalho local deste arquivo
    centrais.push(ch, nome);

    offset += lh.length + nome.length + comprimido.length;
  }

  const central = Buffer.concat(centrais);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(arquivos.length, 8);
  eocd.writeUInt16LE(arquivos.length, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locais, central, eocd]);
}

/** Estilos: 0 = padrão (Geral) · 1 = número com 4 casas fixas (numFmt 164). */
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
  + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
  + `<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0000"/></numFmts>`
  + `<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>`
  // O Excel exige as duas fills padrão (none + gray125) nesta ordem, senão recusa o arquivo.
  + `<fills count="2"><fill><patternFill patternType="none"/></fill>`
  + `<fill><patternFill patternType="gray125"/></fill></fills>`
  + `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`
  + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`
  + `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`
  + `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>`
  + `</styleSheet>`;

/**
 * Gera um .xlsx de uma aba.
 * @param aba       nome da planilha (Excel limita a 31 caracteres)
 * @param linhas    matriz de células; a primeira linha costuma ser o cabeçalho
 * @param opts.decimais4  índices (base 0) das colunas que saem com 4 casas fixas.
 *                        O cabeçalho (linha 0) nunca recebe formato numérico.
 */
export function gerarXlsx(aba: string, linhas: Celula[][], opts?: { decimais4?: number[] }): Buffer {
  const dec4 = new Set(opts?.decimais4 ?? []);
  const corpo = linhas.map((linha, r) => {
    const cels = linha.map((v, c) => {
      const ref = `${colName(c)}${r + 1}`;
      if (v === null || v === undefined || v === '') return `<c r="${ref}"/>`;
      if (typeof v === 'number' && Number.isFinite(v)) {
        const s = (r > 0 && dec4.has(c)) ? ' s="1"' : '';
        return `<c r="${ref}"${s}><v>${v}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
    }).join('');
    return `<row r="${r + 1}">${cels}</row>`;
  }).join('');

  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<sheetData>${corpo}</sheetData></worksheet>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"`
    + ` xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`
    + `<sheets><sheet name="${esc(aba).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>`
    + `</Relationships>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>`
    + `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
    + `</Relationships>`;

  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
    + `<Default Extension="xml" ContentType="application/xml"/>`
    + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
    + `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    + `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`
    + `</Types>`;

  const b = (s: string) => Buffer.from(s, 'utf8');
  return zip([
    { nome: '[Content_Types].xml', dados: b(types) },
    { nome: '_rels/.rels', dados: b(rels) },
    { nome: 'xl/workbook.xml', dados: b(workbook) },
    { nome: 'xl/_rels/workbook.xml.rels', dados: b(wbRels) },
    { nome: 'xl/styles.xml', dados: b(STYLES) },
    { nome: 'xl/worksheets/sheet1.xml', dados: b(sheet) },
  ]);
}
