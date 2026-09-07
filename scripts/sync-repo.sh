#!/usr/bin/env bash
# ============================================================================
#  Sincroniza SÓ os arquivos relevantes do AduanExp para o repositório git em
#  T:\Aduanexp e commita (padrão RepOne: nada de node_modules/dist/segredos).
#  Rodar a cada fim de sessão:  bash scripts/sync-repo.sh "mensagem do commit"
#  NUNCA envia: .env, deploy.env (SSH), certificados, node_modules, dist, build.
# ============================================================================
set -e
SRC="/e/Sistemas_ia/Aduanexp"
DEST="/t/Aduanexp"
MSG="${1:-chore: sync $(date '+%Y-%m-%d %H:%M')}"

mkdir -p "$DEST"
[ -d "$DEST/.git" ] || git -C "$DEST" init -q

# 1) espelha o destino: limpa tudo (menos .git) e recopia só o relevante
find "$DEST" -mindepth 1 -maxdepth 1 ! -name '.git' -exec rm -rf {} +

# 2) copia apenas as pastas/arquivos de código (exclui deps/build/segredos)
tar -C "$SRC" \
  --exclude='node_modules' --exclude='dist' --exclude='build' \
  --exclude='_deploy*' --exclude='*.log' \
  --exclude='.env' --exclude='*.env' --exclude='deploy.env' \
  --exclude='*.pfx' --exclude='*.p12' \
  -cf - backend frontend db docs DS scripts CLAUDE.md README.md \
  | tar -C "$DEST" -xf -

# 3) rede de segurança extra: apaga qualquer .env que tenha escapado
find "$DEST" -name '*.env' -type f -delete 2>/dev/null || true

# 4) .gitignore (após a cópia, para não ser apagado pela limpeza)
cat > "$DEST/.gitignore" <<'EOF'
node_modules/
dist/
dist-ssr/
build/
*.log
logs/
_deploy*/
.env
.env.*
!.env.example
deploy.env
**/deploy.env
*.pfx
*.p12
*.local
.vscode/*
.idea/
.DS_Store
.claude/
.agent/
*.docx
EOF

git -C "$DEST" add -A
if git -C "$DEST" diff --cached --quiet; then
  echo "= nada novo para commitar ="
else
  git -C "$DEST" commit -q -m "$MSG" -m "Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
  echo "✓ commit: $MSG"
fi
echo "✓ Repositório atualizado em $DEST"
echo "  arquivos rastreados: $(git -C "$DEST" ls-files | wc -l)"
