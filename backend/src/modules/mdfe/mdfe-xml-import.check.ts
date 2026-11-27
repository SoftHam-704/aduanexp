// Testes PUROS do leitor de XML de MDF-e (sem banco). Rodar: npx tsx src/modules/mdfe/mdfe-xml-import.check.ts
import { lerMdfeXml, camposDoVeiculo, compararCampos, tipoPropDoCodigo, separarForaDaFaixa } from './mdfe-xml-import';
import { tpProp, codigoRodado, codigoCarroceria } from './mdfe-payload';

let falhas = 0;
const ok = (nome: string, cond: boolean) => { console.log(`${cond ? '✓' : '✗'} ${nome}`); if (!cond) falhas++; };

const CNPJ = '11222333000181';
const xml = (o: { cStat?: string; emit?: string; prop?: boolean; tpRod?: string } = {}) => `<?xml version="1.0"?>
<mdfeProc xmlns="http://www.portalfiscal.inf.br/mdfe" versao="3.00"><MDFe><infMDFe Id="MDFe50261111222333000181580020000002071000002071" versao="3.00">
<ide><cUF>50</cUF><tpAmb>1</tpAmb><tpEmit>2</tpEmit><mod>58</mod><serie>2</serie><nMDF>207</nMDF><dhEmi>2026-11-26T16:29:00-04:00</dhEmi><UFIni>SP</UFIni><UFFim>MS</UFFim></ide>
<emit><CNPJ>${o.emit ?? CNPJ}</CNPJ><IE>1</IE><xNome>EXPORTADORA TESTE</xNome><enderEmit><UF>MS</UF></enderEmit></emit>
<infModal versaoModal="3.00"><rodo><infANTT><RNTRC>12345678</RNTRC></infANTT>
<veicTracao><cInt>1</cInt><placa>QJX4E40</placa><RENAVAM>01234567890</RENAVAM><tara>8500</tara><capKG>0</capKG>
${o.prop === false ? '' : '<prop><CNPJ>52628042000175</CNPJ><RNTRC>87654321</RNTRC><xNome>TRANSPORTES X</xNome><IE>262950499</IE><UF>SC</UF><tpProp>2</tpProp></prop>'}
<condutor><xNome>JOAO DA SILVA</xNome><CPF>52998224725</CPF></condutor><tpRod>${o.tpRod ?? '03'}</tpRod><tpCar>00</tpCar><UF>MS</UF></veicTracao>
<veicReboque><cInt>2</cInt><placa>HTS-9506</placa><tara>7200</tara><capKG>33000</capKG><prop><CPF>03083819986</CPF><RNTRC>11112222</RNTRC><xNome>FULANO</xNome><IE>ISENTO</IE><UF>PR</UF><tpProp>1</tpProp></prop><tpCar>03</tpCar><UF>PR</UF></veicReboque>
</rodo></infModal></infMDFe></MDFe>
<protMDFe versao="3.00"><infProt><cStat>${o.cStat ?? '100'}</cStat></infProt></protMDFe></mdfeProc>`;

const r = lerMdfeXml(xml(), CNPJ);
ok('lê MDF-e autorizado da própria empresa', r.ok === true);
if (r.ok) {
  const m = r.mdfe;
  ok('chave/série/número', m.chave.length === 44 && m.serie === '2' && m.numero === '207');
  ok('tração: placa, tara, tpRod, UF do VEÍCULO (não a do proprietário)', m.tracao?.placa === 'QJX4E40' && m.tracao?.tara === 8500 && m.tracao?.tpRod === '03' && m.tracao?.uf === 'MS');
  ok('proprietário da tração (CNPJ, RNTRC, tpProp 2)', m.tracao?.prop?.doc === '52628042000175' && m.tracao?.prop?.rntrc === '87654321' && m.tracao?.prop?.tpProp === '2');
  ok('reboque: placa normalizada sem hífen, capKG, tpCar, UF', m.reboques.length === 1 && m.reboques[0].placa === 'HTS9506' && m.reboques[0].capKG === 33000 && m.reboques[0].tpCar === '03' && m.reboques[0].uf === 'PR');
  ok('condutor com CPF', m.condutores.length === 1 && m.condutores[0].cpf === '52998224725');
  const ct = camposDoVeiculo(m.tracao!, '03');
  ok('cavalo: tipo Cavalo, rodado "Cavalo mecânico", carroceria "Não aplicável", capKG 0 NÃO vira capacidade', ct.tipo === 'Cavalo' && ct.tipo_rodado === 'Cavalo mecânico' && ct.tipo_carroceria === 'Não aplicável' && ct.capacidade_kg === null);
  ok('cavalo com <prop> → proprio=false, proprietário "Outros"', ct.proprio === false && ct.proprietario_tipo === 'Outros');
  const cr = camposDoVeiculo(m.reboques[0], '03');
  ok('reboque puxado por cavalo → Semi-reboque, Graneleira, TAC-Independente', cr.tipo === 'Semi-reboque' && cr.tipo_carroceria === 'Granelera' && cr.proprietario_tipo === 'TAC-Independente');
  ok('ida e volta: cartões gravados voltam ao mesmo código SEFAZ', codigoRodado(ct.tipo_rodado) === '03' && codigoCarroceria(ct.tipo_carroceria, '03') === '00' && codigoCarroceria(cr.tipo_carroceria) === '03');
  ok('tpProp 0/1/2 → tipo → tpProp de volta', ['0', '1', '2'].every((c) => tpProp(tipoPropDoCodigo(c)) === Number(c)));
  const cmp = compararCampos(ct, { tipo: 'Truck', tara_kg: 8000, renavam: '', proprietario_rntrc: '87654321', proprietario_cpf_cnpj: '52.628.042/0001-75' });
  ok('compara: preenche vazio (renavam), diverge tara, ignora tipo existente, doc formatado = igual',
    cmp.preencher.renavam === '01234567890' && cmp.divergencias.length === 1 && cmp.divergencias[0].campo === 'tara_kg' && !('tipo' in cmp.preencher));
  ok('veículo novo: preenche tudo, sem divergência', compararCampos(ct, null).divergencias.length === 0 && compararCampos(ct, null).preencher.tipo === 'Cavalo');
}
{
  const r2 = lerMdfeXml(xml(), CNPJ);
  if (r2.ok) {
    const ct = camposDoVeiculo(r2.mdfe.tracao!, '03');
    ok('"0" do legado em carroceria/rodado/tipo de proprietário conta como VAZIO (é preenchido, não diverge)',
      (() => { const c = compararCampos(ct, { tipo_carroceria: '0', tipo_rodado: '0', proprietario_tipo: '0' }); return c.preencher.tipo_carroceria === 'Não aplicável' && c.preencher.tipo_rodado === 'Cavalo mecânico' && c.preencher.proprietario_tipo === 'Outros' && c.divergencias.length === 0; })());
  }
  const p = lerMdfeXml(xml({ prop: false }), CNPJ);
  if (p.ok) {
    const cp = camposDoVeiculo(p.mdfe.tracao!, '03');
    ok('XML sem <prop> × cadastro com dono TERCEIRO → divergência', compararCampos(cp, { proprietario_cpf_cnpj: '52628042000175' }, CNPJ).divergencias.some((d) => d.campo === 'proprietario_cpf_cnpj'));
    ok('XML sem <prop> × cadastro com dono = EMITENTE → sem divergência', compararCampos(cp, { proprietario_cpf_cnpj: CNPJ }, CNPJ).divergencias.length === 0);
  }
  const fx: Record<string, any> = { tara_kg: 120, capacidade_kg: 33000 };
  const av = separarForaDaFaixa(fx);
  ok('tara fora da faixa do banco sai dos campos e vira aviso', av.length === 1 && fx.tara_kg === undefined && fx.capacidade_kg === 33000);
}
const truck = lerMdfeXml(xml({ tpRod: '01' }), CNPJ);
ok('truck puxa REBOQUE (não semi)', truck.ok && camposDoVeiculo(truck.mdfe.reboques[0], '01').tipo === 'Reboque' && camposDoVeiculo(truck.mdfe.tracao!, '01').tipo === 'Truck');
const proprio = lerMdfeXml(xml({ prop: false }), CNPJ);
ok('sem <prop> → veículo próprio, sem campos de proprietário', proprio.ok && camposDoVeiculo(proprio.mdfe.tracao!, '03').proprio === true && camposDoVeiculo(proprio.mdfe.tracao!, '03').proprietario_cpf_cnpj === undefined);
const rej = lerMdfeXml(xml({ cStat: '217' }), CNPJ);
ok('não autorizado → recusa com motivo', !rej.ok && /cStat 217/.test((rej as any).motivo));
const outra = lerMdfeXml(xml({ emit: '99888777000166' }), CNPJ);
ok('outra empresa → recusa com motivo', !outra.ok && /outra empresa/.test((outra as any).motivo));
ok('lixo → recusa', !lerMdfeXml('<NFe/>', CNPJ).ok);

console.log(falhas ? `\n${falhas} FALHA(S).` : '\nTodos os testes passaram.');
process.exit(falhas ? 1 : 0);
