// DANFE próprio — a representação impressa da NF-e de exportação.
//
// Por que a casa tem um DANFE seu: o da ACBr não imprime as DUAS unidades (comercial e
// tributável) nas colunas UNID/QTDE/VALOR UNITÁRIO, e a API REST deles não expõe a propriedade
// que faz isso (`ImprimeValor = iuComercialETributavel`, que só existe no componente Delphi).
// O despachante paraguaio exige as duas. Levantamento completo em `docs/DANFE_PROPRIO.md`.

import { useEffect, useRef, useState } from 'react';
import { api } from '@/shared/lib/api';
import { exportarPdf } from '@/shared/lib/dom-pdf';
import { code128c } from '@/shared/lib/code128';

// Geometria oficial (px @96dpi) × fator de leitura. A4 retrato com margens 6/7/7/7mm:
// faixa útil 197mm = 744,57px de largura e 283mm = 1069,6px de altura.
const ESCALA = 1.42;
const LARG = 744.57 * ESCALA;
const ALT_PAGINA = 1069.6 * ESCALA;
const e = (px: number) => px * ESCALA;      // medida da régua → medida da tela
// 14/08/2026 — os fiscais da SEFAZ reclamaram da letra no guichê. `f()` é o knob ÚNICO das
// fontes: soma AUMENTO_FONTE ao número da régua antes de escalar, então rótulo e valor sobem
// juntos e a proporção do modelo oficial é preservada. Usar `e()` só para MEDIDA, `f()` para
// FONTE. Se pedirem mais, mexer aqui — não campo a campo.
const AUMENTO_FONTE = 1;
const f = (px: number) => e(px + AUMENTO_FONTE);
const preto = '#000';

/** Régua do quadro "DADOS DOS PRODUTOS / SERVIÇOS", em px do modelo oficial. */
const COLUNAS: { rot: string; larg: number; al: 'left' | 'center' | 'right' }[] = [
  // 18/08/2026 — CÓDIGO alargado de 60,47 para 66 e a DESCRIÇÃO reduzida na mesma medida
  // (a soma 281,95 é preservada, senão os percentuais da tabela deixam de fechar).
  // Motivo: os códigos da casa têm 13 caracteres ("0107.00018.00") e, com o +1px de fonte de
  // 14/08, deixaram de caber — o código saía impresso POR CIMA da descrição. A régua oficial
  // vale como proporção, mas coluna que não comporta o dado real vira documento ilegível.
  { rot: 'CÓDIGO\nPRODUTO', larg: 66, al: 'center' },
  { rot: 'DESCRIÇÃO DO PRODUTO / SERVIÇO', larg: 215.95, al: 'left' },
  { rot: 'NCM/SH', larg: 37.8, al: 'center' },
  { rot: 'O/CST', larg: 26.46, al: 'center' },
  { rot: 'CFOP', larg: 24.57, al: 'center' },
  { rot: 'UNID', larg: 22.68, al: 'center' },            // uCom ⏎ uTrib
  { rot: 'QTDE', larg: 51.02, al: 'right' },             // qCom ⏎ qTrib
  { rot: 'VALOR\nUNITÁRIO', larg: 45.35, al: 'right' },  // vUnCom ⏎ vUnTrib
  { rot: 'VALOR\nDESCONTO', larg: 39.31, al: 'right' },
  { rot: 'VALOR\nTOTAL', larg: 45.35, al: 'right' },
  { rot: 'BASE DE\nCÁLC. ICMS', larg: 45.35, al: 'right' },
  { rot: 'VALOR\nICMS', larg: 41.57, al: 'right' },
  { rot: 'VALOR\nIPI', larg: 41.57, al: 'right' },
  { rot: 'ALÍQ.\nICMS', larg: 20.79, al: 'center' },
  { rot: 'ALÍQ.\nIPI', larg: 20.79, al: 'center' },
];

/** Nº da NF-e como o DANFE imprime: 9 dígitos em grupos de 3 — 17333 vira 000.017.333. */
const nNFe = (v: any) => String(v ?? '').padStart(9, '0').replace(/(\d{3})(?=\d)/g, '$1.');
const serieFmt = (v: any) => String(v ?? '').padStart(3, '0');
/** Rótulo do frete como no modelo oficial: código + descrição. */
const FRETE: Record<string, string> = { '0': '0-Por conta do Rem', '1': '1-Por conta do Dest', '2': '2-Por conta de Terceiros', '3': '3-Transp. Próprio Rem', '4': '4-Transp. Próprio Dest', '9': '9-Sem Transporte' };
const q4 = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const m2v = (v: any) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const duasLinhas = (uCom: string, uTrib: string, a: string, b: string, mostrar: boolean) =>
  (!mostrar || (uCom || '').toUpperCase() === (uTrib || '').toUpperCase()) ? a : `${a}\n${b}`;

// 1px para bordas internas horizontais e verticais.
const linha = `1px solid ${preto}`;
// `overflow: hidden` é a rede de segurança: com `tableLayout: fixed`, conteúdo que não coube
// vazava POR CIMA da célula vizinha em vez de ser cortado. Melhor um dado truncado — que o
// conferente percebe — do que dois campos impressos um sobre o outro, que ele lê errado.
const cel: React.CSSProperties = { borderRight: linha, borderBottom: linha, padding: `2px ${e(2)}px`, color: preto, verticalAlign: 'top', fontSize: f(8), lineHeight: 1.18, boxSizing: 'border-box', overflow: 'hidden' };
const rotulo: React.CSSProperties = { fontSize: f(7), lineHeight: 1.1, color: preto, whiteSpace: 'pre-line' };
const VALOR = 11;
const caixa: React.CSSProperties = { borderRight: linha, borderBottom: linha, padding: `${e(1)}px ${e(3)}px`, boxSizing: 'border-box', minWidth: 0 };
const faixa: React.CSSProperties = { fontSize: f(7), fontWeight: 700, color: preto, padding: `${e(1.5)}px 0 ${e(0.5)}px` };

/** Campo do DANFE: rótulo miúdo em cima, valor embaixo. */
function Campo({ label, valor, flex, largura, alinhar = 'left', forte, alturaMin, compacto, semBordaDireita }:
  { label: string; valor?: any; flex?: number; largura?: number; alinhar?: 'left' | 'center' | 'right'; forte?: boolean; alturaMin?: number; compacto?: boolean; semBordaDireita?: boolean }) {
  return (
    <div style={{
      ...caixa,
      flex: flex ?? (largura ? 'none' : 1),
      width: largura ? e(largura) : undefined,
      borderRight: semBordaDireita ? 'none' : linha,
    }}>
      <div style={compacto ? { ...rotulo, fontSize: f(6.2), whiteSpace: 'nowrap' } : rotulo}>{label}</div>
      <div style={{ fontSize: f(VALOR), lineHeight: 1.15, textAlign: alinhar, fontWeight: forte ? 700 : 400, minHeight: e(alturaMin ?? 9), overflowWrap: 'anywhere' }}>{valor ?? ''}</div>
    </div>
  );
}

/** Código de barras da chave — Code128C renderizado em Canvas → imagem. */
function Barras({ chave }: { chave: string }) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [src, setSrc] = useState('');

  useEffect(() => {
    const barras = code128c(chave);
    const totalModulos = barras.reduce((s, b) => s + b.largura, 0);
    const quietZone = 10;
    const totalComQuiet = quietZone + totalModulos + quietZone;

    const MODULO_PX = 3;
    const canvasW = totalComQuiet * MODULO_PX;
    const canvasH = 50 * MODULO_PX;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    ctx.fillStyle = preto;
    let x = quietZone * MODULO_PX;
    for (const b of barras) {
      if (b.barra) {
        ctx.fillRect(x, 0, b.largura * MODULO_PX, canvasH);
      }
      x += b.largura * MODULO_PX;
    }

    setSrc(canvas.toDataURL('image/png'));
  }, [chave]);

  if (!src) return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'center' }}>
      <img ref={imgRef} src={src} alt="Código de barras"
        style={{ width: e(270), height: e(42), display: 'block', imageRendering: 'crisp-edges' } as any} />
    </div>
  );
}

/**
 * A folha do DANFE.
 */
export function DanfeFolha({ d, refFolha }: { d: any; refFolha?: React.Ref<HTMLDivElement> }) {
  const emit = d?.emit || {}; const dest = d?.dest || {}; const tot = d?.total || {};
  const tr = d?.transp || {}; const vol = d?.vol || {};
  const impressoEm = new Date().toLocaleString('pt-BR');
  return (
    <div ref={refFolha} style={{
      background: '#fff', width: LARG, minHeight: ALT_PAGINA, color: preto,
      fontFamily: "'Times New Roman',Times,serif", fontSize: f(8),
      display: 'flex', flexDirection: 'column', boxShadow: '0 10px 40px -12px rgba(0,0,0,.7)',
      padding: e(10), boxSizing: 'border-box',
    }}>
      {/* Moldura externa única para o documento inteiro.
          `flex:1 0 auto` = parte da altura natural e CRESCE até o fim da folha; sem isso a
          moldura para onde o conteúdo acaba e o quadro de produtos não tem espaço para esticar. */}
      <div style={{ borderTop: linha, borderLeft: linha, width: '100%', display: 'flex', flexDirection: 'column', flex: '1 0 auto' }}>

        {/* ── CANHOTO (recibo de entrega) ─────────────────────────────────────────── */}
        <div style={{ display: 'flex' }}>
          <div style={{ ...caixa, flex: 1, padding: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: f(6.2), lineHeight: 1.2, padding: `${e(1)}px ${e(3)}px` }}>
              RECEBEMOS DE <b>{emit.nome}</b> OS PRODUTOS E/OU SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA ABAIXO. EMISSÃO: {d.dhEmi} VALOR TOTAL: R$ {m2v(tot.vNF)} DESTINATÁRIO: {dest.nome} - {dest.endereco} {dest.municipio}-{dest.uf}
            </div>
            <div style={{ display: 'flex', marginTop: 'auto' }}>
              <div style={{ ...caixa, flex: 1, borderBottom: 'none' }}>
                <div style={rotulo}>DATA DE RECEBIMENTO</div>
                <div style={{ minHeight: e(13) }} />
              </div>
              <div style={{ ...caixa, flex: 2, borderBottom: 'none' }}>
                <div style={rotulo}>IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR</div>
                <div style={{ minHeight: e(13) }} />
              </div>
            </div>
          </div>
          <div style={{ ...caixa, width: e(96), textAlign: 'center', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ fontSize: f(13), fontWeight: 700 }}>NF-e</div>
            <div style={{ fontSize: f(9), fontWeight: 700 }}>Nº. {nNFe(d.nNF)}</div>
            <div style={{ fontSize: f(8) }}>Série {serieFmt(d.serie)}</div>
          </div>
        </div>

        {/* Linha tracejada divisória do canhoto */}
        <div style={{ borderBottom: `1px dashed ${preto}`, margin: 0, width: '100%' }} />

        {/* ── CABEÇALHO ───────────────────────────────────────────────────────────── */}
        <div style={{ display: 'flex' }}>
          <div style={{ ...caixa, width: e(309.92), padding: e(3), display: 'flex', flexDirection: 'column' }}>
            <div style={{ ...rotulo, fontStyle: 'italic', textAlign: 'center' }}>IDENTIFICAÇÃO DO EMITENTE</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: e(3), flex: 1, marginTop: e(2) }}>
              {d.logo && (
                <img src={d.logo} alt="" style={{ width: e(98.27), maxHeight: e(81.26), objectFit: 'contain', flex: 'none' }} />
              )}
              <div style={{ flex: 1, textAlign: 'center', minWidth: 0 }}>
                <div style={{ fontSize: f(13), fontWeight: 700, lineHeight: 1.15 }}>{emit.nome}</div>
                <div style={{ fontSize: f(9), lineHeight: 1.3, marginTop: e(3) }}>
                  {emit.endereco}<br />
                  {[emit.bairro, emit.cep && `${emit.cep}`].filter(Boolean).join(' - ')}<br />
                  {[emit.municipio, emit.uf].filter(Boolean).join(' - ')}
                  {emit.fone ? ` Fone/Fax: ${emit.fone}` : ''}
                </div>
              </div>
            </div>
          </div>
          <div style={{ ...caixa, width: e(113.39), textAlign: 'center', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ fontSize: f(14), fontWeight: 700, letterSpacing: '.02em' }}>DANFE</div>
            <div style={{ fontSize: f(6), lineHeight: 1.2, marginTop: e(2) }}>Documento Auxiliar da<br />Nota Fiscal Eletrônica</div>
            <div style={{ display: 'flex', gap: e(4), justifyContent: 'center', alignItems: 'center', marginTop: e(4), fontSize: f(6) }}>
              <span style={{ textAlign: 'left', lineHeight: 1.2 }}>0 - ENTRADA<br />1 - SAÍDA</span>
              <span style={{ border: linha, padding: `0 ${e(5)}px`, fontSize: f(10), fontWeight: 700 }}>{d.tpNF}</span>
            </div>
            <div style={{ fontSize: f(8.5), fontWeight: 700, marginTop: e(4), lineHeight: 1.3 }}>
              Nº. {nNFe(d.nNF)}<br />Série {serieFmt(d.serie)}<br />FOLHA 1/1
            </div>
          </div>
          <div style={{ ...caixa, flex: 1, textAlign: 'center', padding: e(3), display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <Barras chave={d.chave} />
            <div style={{ ...rotulo, marginTop: e(3) }}>CHAVE DE ACESSO</div>
            <div style={{ fontSize: f(8), letterSpacing: '.02em', fontWeight: 700 }}>{(d.chave || '').replace(/(\d{4})/g, '$1 ').trim()}</div>
            <div style={{ fontSize: f(6.4), marginTop: e(3), lineHeight: 1.25 }}>
              Consulta de autenticidade no portal nacional da NF-e<br />www.nfe.fazenda.gov.br/portal ou no site da Sefaz autorizadora
            </div>
          </div>
        </div>
        <div style={{ display: 'flex' }}>
          <Campo label="NATUREZA DA OPERAÇÃO" valor={d.natOp} flex={2} alinhar="center" forte />
          <Campo label="PROTOCOLO DE AUTORIZAÇÃO DE USO" valor={[d.protocolo, d.protocoloData].filter(Boolean).join('  -  ')} flex={1} alinhar="center" forte />
        </div>
        <div style={{ display: 'flex' }}>
          <Campo label="INSCRIÇÃO ESTADUAL" valor={emit.ie} forte />
          <Campo label="INSCRIÇÃO MUNICIPAL" valor={emit.im} />
          <Campo label="INSCR. ESTADUAL DO SUBST. TRIBUTÁRIO" valor={emit.iest} />
          <Campo label="CNPJ" valor={emit.cnpj} />
        </div>

        {/* ── DESTINATÁRIO ────────────────────────────────────────────────────────── */}
        <div style={faixa}>DESTINATÁRIO / REMETENTE</div>
        <div style={{ display: 'flex' }}>
          <Campo label="NOME / RAZÃO SOCIAL" valor={dest.nome} flex={3} forte />
          <Campo label="CNPJ / CPF" valor={dest.cnpj} largura={130} />
          <Campo label="DATA DA EMISSÃO" valor={d.dhEmi} largura={80} alinhar="center" />
        </div>
        <div style={{ display: 'flex' }}>
          <Campo label="ENDEREÇO" valor={dest.endereco} flex={3} forte />
          <Campo label="BAIRRO / DISTRITO" valor={dest.bairro} flex={1} />
          <Campo label="CEP" valor={dest.cep} largura={70} alinhar="center" />
          <Campo label="DATA DA SAÍDA" valor={d.dhSaiEnt} largura={80} alinhar="center" />
        </div>
        <div style={{ display: 'flex' }}>
          <Campo label="MUNICÍPIO" valor={dest.municipio} flex={2} forte />
          <Campo label="FONE / FAX" valor={dest.fone} largura={78} />
          <Campo label="UF" valor={dest.uf} largura={26} alinhar="center" />
          <Campo label="PAÍS" valor={[dest.pais, dest.paisCod && `(${dest.paisCod})`].filter(Boolean).join(' ')} flex={1} />
          <Campo label="INSCRIÇÃO ESTADUAL" valor={dest.ie} largura={108} />
        </div>

        {/* ── FATURA / DUPLICATAS ─────────────────────────────────────────────────── */}
        <div style={faixa}>FATURA / DUPLICATAS</div>
        <div style={{ display: 'flex' }}>
          <div style={{ ...caixa, flex: 1, minHeight: e(20) }} />
        </div>

        {/* ── CÁLCULO DO IMPOSTO ──────────────────────────────────────────────────── */}
        <div style={faixa}>CÁLCULO DO IMPOSTO</div>
        <div style={{ display: 'flex' }}>
          <Campo label="BASE DE CÁLC. DO ICMS" valor={m2v(tot.vBC)} alinhar="right" compacto />
          <Campo label="VALOR DO ICMS" valor={m2v(tot.vICMS)} alinhar="right" compacto />
          <Campo label="BASE DE CÁLC. ICMS S.T." valor={m2v(tot.vBCST)} alinhar="right" compacto />
          <Campo label="VALOR DO ICMS SUBST." valor={m2v(tot.vST)} alinhar="right" compacto />
          <Campo label="V. IMP. IMPORTAÇÃO" valor={m2v(tot.vII)} alinhar="right" compacto />
          <Campo label="V. ICMS UF REMET." valor={m2v(tot.vICMSUFRemet)} alinhar="right" compacto />
          <Campo label="VALOR DO FCP" valor={m2v(tot.vFCP)} alinhar="right" compacto />
          <Campo label="VALOR DO PIS" valor={m2v(tot.vPIS)} alinhar="right" compacto />
          <Campo label="V. TOTAL PRODUTOS" valor={m2v(tot.vProd)} alinhar="right" forte compacto />
        </div>
        <div style={{ display: 'flex' }}>
          <Campo label="VALOR DO FRETE" valor={m2v(tot.vFrete)} alinhar="right" compacto />
          <Campo label="VALOR DO SEGURO" valor={m2v(tot.vSeg)} alinhar="right" compacto />
          <Campo label="DESCONTO" valor={m2v(tot.vDesc)} alinhar="right" compacto />
          <Campo label="OUTRAS DESPESAS" valor={m2v(tot.vOutro)} alinhar="right" compacto />
          <Campo label="VALOR TOTAL IPI" valor={m2v(tot.vIPI)} alinhar="right" compacto />
          <Campo label="V. ICMS UF DEST." valor={m2v(tot.vICMSUFDest)} alinhar="right" compacto />
          <Campo label="V. TOT. TRIB." valor={m2v(tot.vTotTrib)} alinhar="right" compacto />
          <Campo label="VALOR DA COFINS" valor={m2v(tot.vCOFINS)} alinhar="right" compacto />
          <Campo label="V. TOTAL DA NOTA" valor={m2v(tot.vNF)} alinhar="right" forte compacto />
        </div>

        {/* ── TRANSPORTADOR / VOLUMES ─────────────────────────────────────────────── */}
        <div style={faixa}>TRANSPORTADOR / VOLUMES TRANSPORTADOS</div>
        <div style={{ display: 'flex' }}>
          <Campo label="NOME / RAZÃO SOCIAL" valor={tr.nome} flex={3} forte />
          <Campo label="FRETE POR CONTA" valor={FRETE[String(tr.modFrete)] || tr.modFrete} largura={112} compacto />
          <Campo label="CÓDIGO ANTT" valor={tr.rntrc} largura={72} compacto />
          <Campo label="PLACA DO VEÍCULO" valor={tr.placa} largura={72} alinhar="center" compacto />
          <Campo label="UF" valor={tr.placaUF} largura={26} alinhar="center" />
          <Campo label="CNPJ / CPF" valor={tr.cnpj} largura={108} />
        </div>
        <div style={{ display: 'flex' }}>
          <Campo label="ENDEREÇO" valor={tr.endereco} flex={3} />
          <Campo label="MUNICÍPIO" valor={tr.municipio} flex={2} />
          <Campo label="UF" valor={tr.uf} largura={26} alinhar="center" />
          <Campo label="INSCRIÇÃO ESTADUAL" valor={tr.ie} largura={108} />
        </div>
        <div style={{ display: 'flex' }}>
          <Campo label="QUANTIDADE" valor={vol.qVol} largura={78} alinhar="center" forte />
          <Campo label="ESPÉCIE" valor={vol.esp} flex={1} forte />
          <Campo label="MARCA" valor={vol.marca} flex={1} forte />
          <Campo label="NUMERAÇÃO" valor={vol.nVol} flex={1} />
          <Campo label="PESO BRUTO" valor={vol.pesoB ? q4(vol.pesoB) : ''} largura={98} alinhar="right" />
          <Campo label="PESO LÍQUIDO" valor={vol.pesoL ? q4(vol.pesoL) : ''} largura={98} alinhar="right" />
        </div>

        {/* ── DADOS DOS PRODUTOS — cresce para preencher a folha ──────────────────── */}
        <div style={faixa}>DADOS DOS PRODUTOS / SERVIÇOS</div>
        <div style={{ flex: '1 0 auto', display: 'flex', flexDirection: 'column', minHeight: e(120) }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
            <colgroup>{COLUNAS.map((c, i) => <col key={i} style={{ width: `${(c.larg / 744.57) * 100}%` }} />)}</colgroup>
            <thead>
              <tr>{COLUNAS.map((c, i) => (
                <th key={i} style={{ ...cel, ...rotulo, fontSize: f(6.2), fontWeight: 400, textAlign: 'center', padding: `${e(1)}px ${e(2)}px` }}>{c.rot}</th>
              ))}</tr>
            </thead>
            <tbody>
              {d.itens.map((it: any) => {
                const divergem = (it.uCom || '').toUpperCase() !== (it.uTrib || '').toUpperCase();
                const cels = [
                  it.cProd, it.xProd, it.ncm, `${it.origem}/${it.cst}`, it.cfop,
                  duasLinhas(it.uCom, it.uTrib, it.uCom, it.uTrib, !!it.uTrib),
                  duasLinhas(it.uCom, it.uTrib, q4(it.qCom), q4(it.qTrib), divergem && it.qTrib > 0),
                  duasLinhas(it.uCom, it.uTrib, q4(it.vUnCom), q4(it.vUnTrib), divergem && it.vUnTrib > 0),
                  m2v(it.vDesc), m2v(it.vProd), m2v(it.vBC), m2v(it.vICMS), m2v(it.vIPI), m2v(it.pICMS), m2v(it.pIPI),
                ];
                // CÓDIGO (0) e DESCRIÇÃO (1) quebram dentro da própria célula. Sem isso, um
                // código sem espaços não tem onde quebrar e transborda para a coluna vizinha —
                // foi o que imprimiu código sobre descrição (18/08/2026).
                return (
                  <tr key={it.nItem}>
                    {cels.map((v, i) => (
                      <td key={i} style={{ ...cel, textAlign: COLUNAS[i].al, whiteSpace: 'pre-line', overflowWrap: (i === 0 || i === 1) ? 'anywhere' : 'normal' }}>{v}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ flex: 1, display: 'flex', minHeight: e(30) }}>
            {COLUNAS.map((c, i) => (
              <div key={i} style={{ width: `${(c.larg / 744.57) * 100}%`, borderRight: linha, borderBottom: linha, boxSizing: 'border-box' }} />
            ))}
          </div>
        </div>

        {/* ── CÁLCULO DO ISSQN ────────────────────────────────────────────────────── */}
        <div style={faixa}>CÁLCULO DO ISSQN</div>
        <div style={{ display: 'flex' }}>
          <Campo label="INSCRIÇÃO MUNICIPAL" valor={emit.im} />
          <Campo label="VALOR TOTAL DOS SERVIÇOS" valor={m2v(0)} alinhar="right" />
          <Campo label="BASE DE CÁLCULO DO ISSQN" valor={m2v(0)} alinhar="right" compacto />
          <Campo label="VALOR DO ISSQN" valor={m2v(0)} alinhar="right" />
        </div>

        {/* ── DADOS ADICIONAIS ────────────────────────────────────────────────────── */}
        <div style={faixa}>DADOS ADICIONAIS</div>
        <div style={{ display: 'flex' }}>
          <div style={{ ...caixa, flex: 3, minHeight: e(64) }}>
            <div style={rotulo}>INFORMAÇÕES COMPLEMENTARES</div>
            <div style={{ fontSize: f(6.6), lineHeight: 1.3, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{d.infCpl}</div>
          </div>
          <div style={{ ...caixa, flex: 2, minHeight: e(64) }}>
            <div style={rotulo}>RESERVADO AO FISCO</div>
            <div style={{ fontSize: f(6.6), lineHeight: 1.3, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{d.infAdFisco}</div>
          </div>
        </div>

      </div>

      {/* ── RODAPÉ ──────────────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: f(6), paddingTop: e(2) }}>
        <span>Impresso em {impressoEm}</span>
        <span>Gerado pelo AduanExp · SoftHam Sistemas</span>
      </div>
    </div>
  );
}

// 06/10/2026 — generalizado para aceitar `nfeId` além de `processoId`: o menu Fiscal lista
// NF-es diretamente (sem navegar pelo processo) e precisava do MESMO DANFE próprio (com a
// dualidade comercial×tributável), não do PDF nativo da ACBr. Exatamente um dos dois é
// informado; a rota muda, o resto do componente (e a folha) é idêntico.
export function DanfeModal({ processoId, nfeId, onClose }: { processoId?: string; nfeId?: string; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState('');
  const folha = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rota = processoId ? `/processos/${processoId}/danfe-dados` : `/fiscal/nfe/${nfeId}/danfe-dados`;
    api.get(rota)
      .then((r) => setD(r.data.data))
      .catch((ex) => setErro(ex?.response?.data?.message || 'Não foi possível carregar a NF-e autorizada.'));
  }, [processoId, nfeId]);

  function imprimir() {
    const html = folha.current?.outerHTML || '';
    const w = window.open('', '_blank', 'width=900,height=1100'); if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>DANFE ${d?.nNF || ''}</title>`
      + `<style>@page{size:A4 portrait;margin:8mm} body{margin:0;font-family:'Times New Roman',Times,serif;zoom:${(194 / 197) / ESCALA}}</style>`
      + `</head><body>${html}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* */ } }, 350);
  }

  const homolog = d?.ambiente === 'homologacao';

  const btn: React.CSSProperties = { padding: '9px 16px', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer' };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.72)', backdropFilter: 'blur(3px)', zIndex: 1000, display: 'flex', flexDirection: 'column', padding: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, color: '#fff' }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>
          DANFE{d ? ` · NF-e nº ${d.nNF}` : ''}
          {homolog && <span style={{ marginLeft: 10, padding: '2px 8px', borderRadius: 99, background: 'rgba(255,210,0,.18)', color: '#FFD200', fontSize: 11 }}>HOMOLOGAÇÃO — SEM VALOR FISCAL</span>}
        </span>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => folha.current && exportarPdf(folha.current, `DANFE-${d?.nNF || 'nfe'}.pdf`)} disabled={!d} style={{ ...btn, background: '#FFD200', color: '#1E2D3D' }}>Exportar PDF</button>
          <button onClick={imprimir} disabled={!d} style={{ ...btn, background: '#3DD797', color: '#04231b' }}>Imprimir</button>
          <button data-atalho="fechar" onClick={onClose} style={{ ...btn, background: 'transparent', border: '1px solid rgba(255,255,255,.3)', color: '#fff', fontWeight: 400 }}>Fechar</button>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#3a3f46', borderRadius: 8, padding: 20, display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
        {erro && <div style={{ color: '#fff', padding: 30 }}>{erro}</div>}
        {!d && !erro && <div style={{ color: '#fff', padding: 30 }}>Carregando o XML autorizado…</div>}
        {d && <DanfeFolha d={d} refFolha={folha} />}
      </div>
    </div>
  );
}
