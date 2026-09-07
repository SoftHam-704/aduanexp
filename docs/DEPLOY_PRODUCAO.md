# AduanExp — Deploy de Produção (SaveInCloud / Jelastic)

> Domínio: **`app.aduanexp.com.br`** · padrão herdado de RepOne/SalesMasters (Node + pm2 + NGINX LB,
> o **Node serve o frontend buildado**). DB = cluster `salesmaster` (primário gravável).

## Decisão de ambiente (definir antes)
O CNAME `app.aduanexp.com.br` → `sistemas-erp.sp1.br.saveincloud.net.br` já existe no cPanel.
- **Opção 1 — reaproveitar `sistemas-erp` (recomendado):** o ambiente já existe (NGINX 1.28 + Node 22.21)
  e o DNS já aponta pra ele. Ativar = 1 ambiente rodando. **Não há "custo extra"** vs. criar outro — qualquer
  ambiente ativo consome cloudlets. Vantagem: zero rework, CNAME já certo.
- **Opção 2 — ambiente novo `aduanexp`:** isolamento por nome próprio, mas **mesmo custo** de cloudlets e
  exige **trocar o CNAME** para o hostname do ambiente novo.
- **Opção 3 — adicionar nó ao `salesmasters-app` (já "Executando"):** evita um 2º ambiente, mas **acopla**
  AduanExp ao SalesMasters (deploy/restart juntos) — não recomendado para isolamento fiscal.
> Para baixar custo, o lever é **cloudlets reservados baixos + scaling**, não o nº de ambientes.

## 1. Empacotar (na sua máquina)
```powershell
powershell -ExecutionPolicy Bypass -File scripts/package-deploy.ps1
# gera build/AduanExp_DEPLOY.zip  (backend/dist + frontend/dist + db + este doc; sem node_modules)
```

## 2. Subir e instalar (no nó Node do ambiente)
Upload do zip (Deploy Manager do painel, ou SFTP) e descompactar na raiz da app. Depois, via SSH:
```bash
cd <raiz-da-app>/backend
npm ci --omit=dev          # instala só deps de produção
mkdir -p logs
# criar o .env de produção (NÃO vai no zip — ver §3)
pm2 start ecosystem.config.js
pm2 save                    # persiste após reboot
pm2 logs aduanexp-backend
```

## 3. `.env` de produção (criar em `backend/.env`)
```
NODE_ENV=production
# PORT: deixe o SaveInCloud injetar (não fixe). Se precisar, use a porta que o LB aponta.
FRONTEND_URL=https://app.aduanexp.com.br
DB_HOST=node254556-salesmaster.sp1.br.saveincloud.net.br   # primário gravável
DB_PORT=12998
DB_NAME=mastersexport
DB_USER=webadmin
DB_PASSWORD=********
DB_SCHEMA=<schema do tenant em prod>     # dev = softhamdev
JWT_SECRET=<segredo forte de produção>
JWT_EXPIRES_IN=24h
```
> Dentro do SaveInCloud dá pra usar o endereço **interno** do DB (menor latência) se disponível.

## 4. Banco (uma vez)
```bash
# pré-requisito em public (uma vez): pg_trgm em public + cfop/cest
#   psql ... -f db/bootstrap_public_extensions.sql
#   psql ... -f db/fase1b_referencias_public.sql
# schema do tenant:
cd backend && npx tsx scripts/migrate-tenant.ts <schema> ../db/fase1_nucleo.sql
```

## 5. NGINX Load Balancer (painel SaveInCloud)
- **Custom Domains** → adicionar `app.aduanexp.com.br`.
- **Let's Encrypt** (add-on) → emitir SSL p/ `app.aduanexp.com.br` (habilita https + renovação automática).
- O upstream do LB aponta pro nó Node na porta da app; `client_max_body_size` ~50M (uploads/XML).

## 6. Domínio raiz (apex) e e-mail
- `aduanexp.com.br` (apex) **não** aceita CNAME → fazer **redirect 301** no cPanel:
  `aduanexp.com.br` → `https://app.aduanexp.com.br` (ou A record + IP público, se quiser a raiz direta).
- ⚠️ **Não alterar MX/SPF/DKIM/TXT** no cPanel — e-mail @aduanexp.com.br permanece no HostGator.

## 7. Validar
```bash
curl -s https://app.aduanexp.com.br/health     # {"status":"ok",...}
```
Frontend abre em `https://app.aduanexp.com.br` (o Node serve `frontend/dist`; SPA fallback ignora /api e /health).
