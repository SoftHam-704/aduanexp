/**
 * Diagnóstico da rotina de DU-E: o que impede o operador de registrar.
 * Uso: node scripts/diag-due.cjs <schema>   · SOMENTE LEITURA.
 */
const path=require('path');const BACK=path.join(__dirname,'..','backend');
const req=(m)=>require(path.join(BACK,'node_modules',m));
req('dotenv').config({path:path.join(BACK,'.env')});
const {Client}=req('pg');
const schema=process.argv[2]||'colorado';
(async()=>{
const c=new Client({host:process.env.DB_HOST,port:+process.env.DB_PORT,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,ssl:false});
await c.connect(); await c.query(`SET search_path TO "${schema}", public`);
console.log(`schema ${schema}\n`);

const cols=(await c.query(`SELECT column_name::text n FROM information_schema.columns WHERE table_schema::text=$1 AND table_name::text='due' ORDER BY ordinal_position`,[schema])).rows.map(r=>r.n);
console.log('== colunas de due ==\n  '+cols.join(', ')+'\n');

const st=(await c.query(`SELECT status, count(*)::int n FROM due GROUP BY status ORDER BY 2 DESC`)).rows;
console.log('== DU-Es por status ==');
if(!st.length) console.log('  (nenhuma DU-E gravada)');
for(const r of st) console.log('  '+String(r.status).padEnd(28)+r.n);

// Rascunho preso a processo cuja NF-e foi cancelada/rejeitada = a vaga ocupada por nada.
const orf=(await c.query(`
  SELECT d.id, d.status, p.numero AS processo,
         (SELECT x.status FROM nfes_saida x WHERE x.processo_id=p.id AND x.tipo='EXPORTACAO'
           ORDER BY x.criado_em DESC LIMIT 1) AS nfe_status,
         to_char(d.criado_em,'DD/MM/YYYY HH24:MI') AS criada
    FROM due d
    JOIN LATERAL (SELECT processo_id FROM due_nfes WHERE due_id=d.id
                  UNION SELECT d.processo_id WHERE d.processo_id IS NOT NULL) x ON true   -- DU-E por CRT: N processos; legado: d.processo_id
    JOIN processos p ON p.id=x.processo_id
   ORDER BY d.criado_em`)).rows;
console.log('\n== DU-Es x situação da NF-e do processo ==');
if(!orf.length) console.log('  (nenhuma)');
let orfaos=0;
for(const r of orf){
  const preso = r.status==='RASCUNHO' && r.nfe_status!=='AUTORIZADA';
  if(preso) orfaos++;
  console.log(`  ${preso?'⚠':'·'} proc ${String(r.processo).padEnd(7)} due=${String(r.status).padEnd(12)} nfe=${String(r.nfe_status||'sem nota').padEnd(12)} ${r.criada}`);
}
if(orfaos) console.log(`\n  ⚠ ${orfaos} rascunho(s) ÓRFÃO(S): ocupam a vaga do processo sem nota autorizada por trás.`);

const cfg=(await c.query(`SELECT * FROM config_due LIMIT 1`)).rows[0];
console.log('\n== config_due ==');
if(!cfg){ console.log('  ✗ NÃO CONFIGURADA — sem esta linha não há como registrar.'); }
else for(const k of ['ambiente','registro_habilitado','role_type','urf_despacho','recinto_despacho','urf_embarque','recinto_embarque','forma_exportacao'])
  console.log(`  ${(cfg[k]===null||cfg[k]==='')?'✗':'✓'} ${k.padEnd(22)} ${cfg[k]===null?'(vazio)':cfg[k]}`);

const ce=(await c.query(`SELECT certificado_enviado_em, cnpj FROM config_emitente LIMIT 1`)).rows[0]||{};
console.log('\n== certificado ==');
console.log(`  ${ce.certificado_enviado_em?'✓':'✗'} A1 na ACBr: ${ce.certificado_enviado_em?new Date(ce.certificado_enviado_em).toLocaleString('pt-BR'):'NÃO enviado'}`);

// Chave de 44 dígitos da remessa do produtor — exigida no XML da DU-E.
const ch=(await c.query(`
  SELECT count(*) FILTER (WHERE ne.chave IS NULL OR length(trim(ne.chave))<>44)::int ruins,
         count(*)::int total
    FROM notas_entrada ne WHERE ne.ativo`)).rows[0];
console.log('\n== chaves das notas de entrada (a DU-E referencia) ==');
console.log(`  ${ch.ruins?'⚠':'✓'} ${ch.ruins} de ${ch.total} nota(s) sem chave de 44 dígitos`);
await c.end();})();
