const fs=require('fs'),path=require('path');
const tmpl=fs.readFileSync('C:/Users/Systems/.claude/skills/softham-flyer-pdf/templates/proposta.html.tmpl','utf8');
const li=(b,t)=>`<li><span class="check">✓</span> <span><b>${b}</b> ${t}</span></li>`;
const map={
 TITLE:'Proposta — Certificação OEA Essencial',
 LOGO_URL:'softham-logo-color.png',
 ADDRESS_LINE_1:'Rua Tristão dos Santos, 633', ADDRESS_LINE_2:'Campo Grande — MS', PHONE:'(67) 9 9607-8885',
 TITLE_LINE_1:'CERTIFICAÇÃO OEA', TITLE_LINE_2:'PARA COMERCIAL EXPORTADORA',
 SUBTITLE_HTML:'O nível <strong>Essencial</strong>, criado pela Receita em 2026, foi feito para a sua empresa.<br>Nós conduzimos o caminho inteiro — do diagnóstico à decisão.',
 TEXT_INTRO_HTML:[
  '<p>As indústrias que vendem para exportação estão pedindo o <strong>certificado OEA</strong> aos seus parceiros. Quem não tiver, corre o risco de ficar de fora da próxima negociação.</p>',
  '<p>Até 2025 o caminho era um questionário de <strong>77 itens e 33 procedimentos escritos</strong>. Por isso tantos requerimentos ficaram parados "em preenchimento" no Portal Único.</p>',
  '<p>A <strong>IN RFB 2.318/2026</strong> mudou isso: o <strong>OEA-Conformidade Essencial</strong> é exclusivo de comerciais exportadoras, <strong>dispensa o questionário e as evidências</strong>, não tem visita de validação e a Receita analisa apenas admissibilidade, histórico e viabilidade financeira.</p>',
  '<p>A SoftHam conhece a sua operação de exportação indireta por dentro — e já sabe exatamente onde estão as exigências.</p>'].join(''),
 IMAGE_URL:'foto-fronteira.jpg', IMAGE_BADGE:'OEA Essencial', IMAGE_ALT:'Gestor de logística conferindo documentos ao lado de caminhão de exportação na fronteira',
 FEATURES_TITLE_PREFIX:'O que está incluído', FEATURES_TITLE_ACCENT:'— do começo ao fim',
 FEATURES_HTML:[
  li('Diagnóstico de enquadramento:','confirmamos que a empresa se qualifica como comercial exportadora e checamos tempo de atuação, CND, DTE e ECD.'),
  li('Lista de pendências e documentos','organizada junto com o seu contador, antes de qualquer protocolo.'),
  li('Requerimento no Portal Único','conduzido tela a tela com o seu responsável legal — o certificado digital continua com ele.'),
  li('Pontos de contato e acompanhamento','das comunicações da Receita no DTE até a decisão.'),
  li('Plano de gerenciamento de riscos aduaneiros,','o critério que mantém o certificado, montado sobre os seus dados reais de operação.'),
  li('Modelo de autoavaliação anual','pronto para o primeiro ano de certificação.')].join(''),
 STRIPE_HEADLINE:'Investimento único: R$ 2.500,00',
 STRIPE_TEXT_HTML:'Sem mensalidade. Inclui diagnóstico, requerimento, acompanhamento até a decisão da Receita, o <strong>plano de riscos aduaneiros</strong> e o <strong>modelo de autoavaliação anual</strong>.',
 CALLOUT_TEXT_HTML:'A decisão é da Receita Federal. <strong>O que garantimos é o caminho certo, a documentação em ordem e o acompanhamento até o fim.</strong>',
 CLOSING_HTML:[
  '<p><strong>O que o certificado traz:</strong> o nome da empresa na lista oficial da Receita, o uso da marca OEA, prioridade de análise e canal direto com a Aduana — e a resposta pronta quando o seu fornecedor perguntar.</p>',
  '<p><strong>Depois de certificada,</strong> a empresa mantém a regularidade fiscal, o gerenciamento de riscos e uma autoavaliação por ano, com revalidação a cada 4 anos. Deixamos tudo isso montado na entrega.</p>',
  '<p style="font-size:11px;color:#666">Não incluídos: taxas e certidões, regularização de pendências fiscais e honorários do contador. Se a empresa não se enquadrar no nível Essencial, apresentamos antes de começar a proposta do nível Qualificado.</p>'].join(''),
 CTA_LABEL:'Vamos começar? Fale com a gente:', CTA_PHONE:'(67) 9 9607-8885',
 SIGN_NAME:'Hamilton Silva', SIGN_ROLE:'SoftHam Sistemas', SIGN_PRODUCT:'OEA Essencial', SIGN_PRODUCT_SUB:'certificação para comerciais exportadoras',
};
let h=tmpl; for(const [k,v] of Object.entries(map)) h=h.replaceAll('{{'+k+'}}',v);
const left=h.match(/\{\{[A-Z_0-9]+\}\}/g); if(left){console.log('FALTOU',left);process.exit(1);}
fs.writeFileSync(path.join(__dirname,'proposta.html'),h); console.log('ok');
