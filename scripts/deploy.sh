#!/usr/bin/env bash
# ============================================================================
#  Deploy do AduanExp pro SaveInCloud/Jelastic (padrão emissor-v2).
#  Builda backend(dist)+frontend(dist) → tar → pscp → plink + pm2 reload (pedido do dono, 26/11/2026).
#  Atualiza SÓ os dist; .env e node_modules do servidor NÃO são tocados.
#  Guarda: só prossegue se for a pasta do aduanexp (confere backend/package.json).
#  pm2 reload pelo NOME (softham-aduanexp) — nunca 'all', nunca outro app.
#  DP1: extrai em staging + valida ANTES de tocar no que está no ar; backup
#       (dist.bak) + swap atômico; health-check HTTP pós-restart com ROLLBACK
#       automático se o app não subir. Nunca deixa o site sem dist válido.
#  Config: scripts/deploy.env.  Uso: bash scripts/deploy.sh [--no-build] [--restart]
#  --restart (27/11/2026, pedido do dono): pm2 restart em vez de reload — só fora do expediente.
# ============================================================================
set -e
cd "$(dirname "$0")/.."
[ -f scripts/deploy.env ] || { echo "✗ falta scripts/deploy.env"; exit 1; }
# shellcheck disable=SC1091
source scripts/deploy.env
TARGET="$SSH_USER@$SSH_HOST"
# Porta do health-check: se não fixada no deploy.env, é DERIVADA do backend/.env do
# servidor (mesma que o app usa), com fallback 3001 — evita rollback de deploy bom.
HEALTH_PORT="${HEALTH_PORT:-}"
HEALTH_PATH="${HEALTH_PATH:-/health}"

BUILD=1; PM2_VERB=reload
for a in "$@"; do case "$a" in --no-build) BUILD=0;; --restart) PM2_VERB=restart;; esac; done
if [ "$BUILD" = 1 ]; then
  echo "▶ build backend + frontend..."
  npm --prefix backend run build
  npm --prefix frontend run build
fi
[ -d backend/dist ] && [ -d frontend/dist ] || { echo "✗ dist ausente"; exit 1; }

echo "▶ empacotando dist..."
rm -rf _deploy _deploy.tgz
mkdir -p _deploy/backend _deploy/frontend
cp -r backend/dist  _deploy/backend/dist
cp -r frontend/dist _deploy/frontend/dist
tar czf _deploy.tgz -C _deploy .

echo "▶ enviando ($TARGET)..."
pscp -P "$SSH_PORT" -i "$SSH_KEY" -batch _deploy.tgz "$TARGET:$REMOTE_DIR/_deploy.tgz"

echo "▶ aplicando (staging→backup→swap atômico→health-check com rollback)..."
REMOTE_CMD="set -e; cd '$REMOTE_DIR';
  test -f backend/package.json || { echo 'ABORT: nao e a pasta do aduanexp'; exit 1; };
  grep -q aduanexp-backend backend/package.json || { echo 'ABORT: package.json nao e do aduanexp'; exit 1; };
  # 1) staging: extrai num diretório novo e valida ANTES de mexer no que está no ar
  rm -rf _stage; mkdir _stage; tar xzf _deploy.tgz -C _stage; rm -f _deploy.tgz;
  test -d _stage/backend/dist && test -d _stage/frontend/dist || { echo 'ABORT: tar incompleto'; rm -rf _stage; exit 1; };
  [ -n \"\$(ls -A _stage/backend/dist 2>/dev/null)\" ] || { echo 'ABORT: backend/dist vazio'; rm -rf _stage; exit 1; };
  [ -f _stage/frontend/dist/index.html ] || { echo 'ABORT: frontend/dist sem index.html'; rm -rf _stage; exit 1; };
  # 2) backup do que está no ar (rollback) — descarta o backup anterior
  rm -rf backend/dist.bak frontend/dist.bak;
  [ -d backend/dist ] && mv backend/dist backend/dist.bak;
  [ -d frontend/dist ] && mv frontend/dist frontend/dist.bak;
  # 3) swap atômico
  mv _stage/backend/dist backend/dist; mv _stage/frontend/dist frontend/dist; rm -rf _stage;
  pm2 $PM2_VERB '$PM2_NAME';
  # 4) descobre a porta REAL do app: HEALTH_PORT do deploy.env → PORT do backend/.env → 3001
  HP='$HEALTH_PORT';
  [ -z \"\$HP\" ] && HP=\$(grep -E '^PORT=' backend/.env 2>/dev/null | head -1 | cut -d= -f2 | tr -d '\r\" ');
  [ -z \"\$HP\" ] && HP=3001;
  # 5) health-check HTTP (via node, sem depender de curl) com retry e timeout de request
  ok=0;
  for i in 1 2 3 4 5 6 7 8; do sleep 2;
    if node -e \"var r=require('http').get('http://127.0.0.1:'+process.argv[1]+'$HEALTH_PATH',function(x){process.exit(x.statusCode===200?0:1)});r.on('error',function(){process.exit(1)});r.setTimeout(2000,function(){r.destroy();process.exit(1)})\" \"\$HP\" 2>/dev/null; then ok=1; break; fi;
  done;
  if [ \"\$ok\" != '1' ]; then
    echo 'HEALTH-FAIL: revertendo p/ dist.bak';
    rm -rf backend/dist frontend/dist;
    [ -d backend/dist.bak ] && mv backend/dist.bak backend/dist;
    [ -d frontend/dist.bak ] && mv frontend/dist.bak frontend/dist;
    pm2 $PM2_VERB '$PM2_NAME';
    echo DEPLOY-ROLLBACK; exit 1;
  fi;
  echo DEPLOY-OK"
plink -ssh -P "$SSH_PORT" -i "$SSH_KEY" -batch "$TARGET" "$REMOTE_CMD"

rm -rf _deploy _deploy.tgz
echo "✓ Deploy concluído → https://www.aduanexp.com.br"
