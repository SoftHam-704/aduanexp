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

/**
 * Quadro "DADOS DOS PRODUTOS / SERVIÇOS": as colunas do modelo oficial da Reforma
 * (`E:\Acbr\Exemplos\ACBrDFe\ACBrNFe\Delphi\Report\NFe\DANFeRetrato_RTC.fr3`), com duas réguas
 * de largura, ambas somando 744,57. Sem IBS/CBS/IS no item (exportação, imune), as colunas de
 * tributos só levam ICMS e a folga vai para a descrição.
 */
const TITULOS = ['DESCRIÇÃO DO PRODUTO / SERVIÇO', 'CST /\nCFOP', 'QTD / UN', 'VLR UNIT', 'VLR TOTAL', 'BASES DE CÁLCULO', 'ALÍQUOTAS', 'VALOR DOS TRIBUTOS'];
const COM_TRIBUTOS = [115.78, 48.9, 66, 62, 62, 106, 111.78, 172.11];
const SEM_TRIBUTOS = [284.67, 46, 68, 60, 62, 72, 66, 85.9];

/** Código do Regime Tributário, como a NT 2026.010 manda imprimir. */
const CRT: Record<string, string> = { '1': '1 - SIMPLES NACIONAL', '2': '2 - SIMPLES NACIONAL, EXCESSO DE SUBLIMITE', '3': '3 - REGIME NORMAL', '4': '4 - MEI' };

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
const faixa: React.CSSProperties = { fontSize: f(8), fontWeight: 700, color: preto, padding: `${e(3)}px ${e(1)}px ${e(0.5)}px`, borderBottom: `1px solid ${preto}`, borderRight: `1px solid ${preto}` };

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

/** Linha de campos com as larguras do modelo oficial. */
function Faixa({ campos }: { campos: [string, any, number][] }) {
  return (
    <div style={{ display: 'flex' }}>
      {campos.map(([label, valor, larg]) => <Campo key={label} label={label} valor={valor} flex={larg} />)}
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

/** Rótulo à esquerda e número à direita. Sem pontilhado: o exportador de PDF não recorta o excesso. */
function Pilha({ linhas }: { linhas: [string, string][] }) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      {linhas.map(([nome, valor]) => (
        <div key={nome} style={{ display: 'flex', justifyContent: 'space-between', gap: e(2), whiteSpace: 'nowrap' }}>
          <span>{nome}</span>
          <span>{valor}</span>
        </div>
      ))}
    </div>
  );
}

/** Alíquotas e valores vão em duas colunas lado a lado, separadas por barra. */
function Pares({ esquerda, direita }: { esquerda: [string, string][]; direita: [string, string][] }) {
  return (
    <div style={{ display: 'flex', gap: e(2) }}>
      <Pilha linhas={esquerda} />
      <div>{direita.map(([nome]) => <div key={nome}>/</div>)}</div>
      <Pilha linhas={direita} />
    </div>
  );
}

/** Só entra o tributo que o XML traz (NT 2026.010, item 4.6). */
function tributosDoItem(it: any) {
  const g = it.rtc?.ibsCbs; const is = it.rtc?.is;
  const bases: [string, string][] = [['ICMS', m2v(it.vBC)]];
  const aliq: [string, string][] = [['ICMS', `${m2v(it.pICMS)}%`]];
  const val: [string, string][] = [['ICMS', m2v(it.vICMS)]];
  const aliq2: [string, string][] = [];
  const val2: [string, string][] = [];
  if (g) {
    bases.push(['IBS / CBS', m2v(g.vBC)]);
    aliq.push(['IBS UF', `${m2v(g.uf.p)}%`], ['IBS MUN', `${m2v(g.mun.p)}%`]);
    val.push(['IBS UF', m2v(g.uf.v)], ['IBS MUN', m2v(g.mun.v)]);
    aliq2.push(['CBS', `${m2v(g.cbs.p)}%`]);
    val2.push(['CBS', m2v(g.cbs.v)]);
  }
  if (it.vIPI > 0) { aliq2.push(['IPI', `${m2v(it.pIPI)}%`]); val2.push(['IPI', m2v(it.vIPI)]); }
  if (is) { bases.push(['IS', m2v(is.vBC)]); aliq2.push(['IS', `${m2v(is.p)}%`]); val2.push(['IS', m2v(is.v)]); }
  return { bases, aliq, aliq2, val, val2 };
}

/**
 * A folha do DANFE.
 */
export function DanfeFolha({ d, refFolha }: { d: any; refFolha?: React.Ref<HTMLDivElement> }) {
  const emit = d?.emit || {}; const dest = d?.dest || {}; const tot = d?.total || {};
  const tr = d?.transp || {}; const vol = d?.vol || {};
  const impressoEm = new Date().toLocaleString('pt-BR');
  const temRtc = (d?.itens || []).some((it: any) => it.rtc?.ibsCbs || it.rtc?.is);
  const larguras = temRtc ? COM_TRIBUTOS : SEM_TRIBUTOS;
  const pct = (i: number) => `${(larguras[i] / 744.57) * 100}%`;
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
        <div style={{ display: 'flex' }}>
          <Campo label="CÓDIGO DO REGIME TRIBUTÁRIO" valor={CRT[emit.crt] || emit.crt} />
          {/* Campo reservado pela NT: sem conteúdo enquanto não houver tag no XML. */}
          <Campo label="TIPO DE REGIME DE APURAÇÃO DO IBS E DA CBS" />
        </div>

        {/* ── DESTINATÁRIO ────────────────────────────────────────────────────────── */}
        <div style={faixa}>DESTINATÁRIO / REMETENTE</div>
        <div style={{ display: 'flex' }}>
          <Campo label="NOME / RAZÃO SOCIAL" valor={dest.nome} flex={3} forte />
          <Campo label="CNPJ / CPF" valor={dest.cnpj} largura={130} />
          <Campo label="DATA DA EMISSÃO" valor={d.dhEmi} largura={100} alinhar="center" />
        </div>
        <div style={{ display: 'flex' }}>
          <Campo label="ENDEREÇO" valor={dest.endereco} flex={3} forte />
          <Campo label="BAIRRO / DISTRITO" valor={dest.bairro} flex={1} />
          <Campo label="CEP" valor={dest.cep} largura={70} alinhar="center" />
          <Campo label="DATA DA SAÍDA" valor={d.dhSaiEnt} largura={100} alinhar="center" />
        </div>
        <div style={{ display: 'flex' }}>
          <Campo label="MUNICÍPIO" valor={dest.municipio} flex={2} forte />
          <Campo label="FONE / FAX" valor={dest.fone} largura={78} />
          <Campo label="UF" valor={dest.uf} largura={26} alinhar="center" />
          <Campo label="PAÍS" valor={[dest.pais, dest.paisCod && `(${dest.paisCod})`].filter(Boolean).join(' ')} flex={1} />
          <Campo label="INSCRIÇÃO ESTADUAL" valor={dest.ie} largura={108} />
        </div>

        {/* ── TOTAIS (NT 2026.010) — larguras medidas no modelo oficial ────────────── */}
        <div style={faixa}>TOTAL DOS PRODUTOS E TOTAL DA NOTA</div>
        <Faixa campos={[
          ['VALOR TOTAL DOS PRODUTOS', m2v(tot.vProd), 125.76], ['VALOR DO FRETE', m2v(tot.vFrete), 168.67],
          ['VALOR DO SEGURO', m2v(tot.vSeg), 170.67], ['DESCONTO', m2v(tot.vDesc), 157.7],
          ['OUTRAS DESPESAS ACESSÓRIAS', m2v(tot.vOutro), 121.77],
        ]} />
        <div style={{ display: 'flex' }}>
          <Campo label="VALOR TOTAL DA NOTA" valor={m2v(tot.vNF)} largura={125.76} forte />
          <div style={{ ...caixa, flex: 1 }} />
        </div>
        <div style={faixa}>TOTAL DO ICMS / IPI</div>
        <Faixa campos={[
          ['BASE DE CÁLCULO DO ICMS', m2v(tot.vBC), 120.77], ['VALOR DO ICMS', m2v(tot.vICMS), 173.67],
          ['BASE DE CÁLCULO DO ICMS ST', m2v(tot.vBCST), 170.67], ['VALOR DO ICMS ST', m2v(tot.vST), 157.7],
          ['VALOR DO IPI', m2v(tot.vIPI), 121.77],
        ]} />
        {/* Quadros facultativos: só aparecem quando a nota traz o valor. */}
        {(tot.vFCP || tot.vFCPST || tot.vICMSUFDest || tot.vFCPUFDest) > 0 && (
          <Faixa campos={[
            ['VALOR DO FCP', m2v(tot.vFCP), 145.72], ['VALOR DO FCP RETIDO POR ST', m2v(tot.vFCPST), 189.64],
            ['VALOR DO DIFAL NA UF DE DESTINO', m2v(tot.vICMSUFDest), 217.58], ['VALOR DO FCP NA UF DE DESTINO', m2v(tot.vFCPUFDest), 191.63],
          ]} />
        )}
        {(tot.vICMSMono || tot.vICMSMonoReten) > 0 && (
          <Faixa campos={[
            ['BC DO ICMS MONOFÁSICO', q4(tot.qBCMono), 145.72], ['VALOR DO ICMS MONOFÁSICO', m2v(tot.vICMSMono), 189.64],
            ['BC DO ICMS MONOFÁSICO POR RETENÇÃO', q4(tot.qBCMonoReten), 217.58], ['VALOR DO ICMS MONOF. POR RETENÇÃO', m2v(tot.vICMSMonoReten), 191.63],
          ]} />
        )}
        <div style={faixa}>TOTAL DO IBS / CBS / IS</div>
        <Faixa campos={[
          ['VALOR DA CBS', m2v(tot.vCBS), 165.68], ['VALOR DO IBS UF', m2v(tot.vIBSUF), 208.6],
          ['VALOR DO IBS MUNICÍPIO', m2v(tot.vIBSMun), 210.6], ['VALOR DO IMPOSTO SELETIVO', m2v(tot.vIS), 159.69],
        ]} />
        {(tot.vIBSMono || tot.vCBSMono || tot.vIBSMonoReten || tot.vCBSMonoReten) > 0 && (
          <Faixa campos={[
            ['VALOR DO IBS MONOFÁSICO', m2v(tot.vIBSMono), 146.72], ['VALOR DA CBS MONOFÁSICA', m2v(tot.vCBSMono), 123.76],
            ['VALOR DO IBS MONOFÁSICO POR RETENÇÃO', m2v(tot.vIBSMonoReten), 308.41], ['CBS MONOF. POR RETENÇÃO', m2v(tot.vCBSMonoReten), 165.68],
          ]} />
        )}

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
            <colgroup>{TITULOS.map((_, i) => <col key={i} style={{ width: pct(i) }} />)}</colgroup>
            <thead>
              <tr>{TITULOS.map((titulo, i) => (
                <th key={i} style={{ ...cel, ...rotulo, fontSize: f(6.4), fontWeight: 700, textAlign: 'center', verticalAlign: 'middle' }}>{titulo}</th>
              ))}</tr>
            </thead>
            <tbody>
              {d.itens.map((it: any) => {
                const divergem = (it.uCom || '').toUpperCase() !== (it.uTrib || '').toUpperCase();
                const trib = tributosDoItem(it);
                // Quantidade e unidade na mesma linha; com unidades iguais, uma linha só.
                const quantidades = duasLinhas(it.uCom, it.uTrib, `${q4(it.qCom)} ${it.uCom}`, `${q4(it.qTrib)} ${it.uTrib}`, divergem && it.qTrib > 0);
                const td: React.CSSProperties = { ...cel, fontSize: f(6.6), whiteSpace: 'pre-line' };
                return (
                  <tr key={it.nItem}>
                    <td style={{ ...td, overflowWrap: 'anywhere' }}>
                      {it.cProd} - {it.xProd}
                      <div style={{ textAlign: 'right' }}>NCM {it.ncm}{it.rtc?.cClassTrib ? ` · cClassTrib ${it.rtc.cClassTrib}` : ''}</div>
                      {it.vDesc > 0 && <div style={{ textAlign: 'right' }}>Desconto {m2v(it.vDesc)}</div>}
                    </td>
                    <td style={td}><Pilha linhas={[['CST', `${it.origem}${it.cst}`], ['CFOP', it.cfop]]} /></td>
                    <td style={{ ...td, textAlign: 'right' }}>{quantidades}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{duasLinhas(it.uCom, it.uTrib, q4(it.vUnCom), q4(it.vUnTrib), divergem && it.vUnTrib > 0)}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{m2v(it.vProd)}</td>
                    <td style={td}><Pilha linhas={trib.bases} /></td>
                    <td style={td}><Pares esquerda={trib.aliq} direita={trib.aliq2} /></td>
                    <td style={td}><Pares esquerda={trib.val} direita={trib.val2} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ flex: 1, display: 'flex', minHeight: e(6) }}>
            {TITULOS.map((_, i) => (
              <div key={i} style={{ width: pct(i), borderRight: linha, borderBottom: linha, boxSizing: 'border-box' }} />
            ))}
          </div>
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
