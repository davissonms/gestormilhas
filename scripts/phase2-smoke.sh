#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────
# GestorMilhas — Phase 2 Smoke (Clientes + Passageiros + Onboarding)
#
# Exits 0 ONLY when every Phase 2 success criterion is provable end-to-end
# against a running API + Postgres:
#
#   SC1 — Cliente CRUD ciclo completo (CLI-01, CLI-02, CLI-03, CLI-04)
#   SC2 — Passageiro titular auto-criado + familiar add (PAX-01, PAX-02, PAX-03)
#   SC3 — Cascading archive + restore (CLI-03)
#   SC4 — Onboarding link + public submit + LGPD server-side (CLI-05, SEC-04)
#   SC5 — Onboarding import idempotente + cross-tenant block (CLI-06)
#
# Composition strategy: this script runs the Phase 1 walking skeleton verbatim
# (regression gate), then continues the API process from its setup, runs the
# Phase 2 cycle, and tears down. It DOES NOT re-implement Phase 1 assertions.
#
# Pre-requirements:
#   - Docker running (Postgres via docker compose)
#   - jq, curl, node, pnpm, psql client in PATH
#   - Repo .env present with DATABASE_URL + JWT secrets + PII keys
#
# Usage:
#   bash scripts/phase2-smoke.sh
#
# Env overrides:
#   API_PORT (default 3001)
#   SKIP_PHASE1=1                 — skip walking-skeleton regression gate (dev)
#   SMOKE_PSQL_DIRECT=1           — use `psql $DATABASE_URL` instead of docker
#                                   compose exec (required in CI)
#   SMOKE_SKIP_SETUP=1            — skip prisma migrate + seed (CI handles this)
#   SMOKE_API_ALREADY_RUNNING=1   — assume API is up; do not boot/teardown
# ─────────────────────────────────────────────────────────────────────────
set -euo pipefail
IFS=$'\n\t'

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

API_PORT="${API_PORT:-3001}"
API_BASE="http://localhost:${API_PORT}/api/v1"
API_LOG="$(mktemp -t gm-p2-api.XXXXXX.log)"
API_PID=""

declare -a RESULTS=()
record() { RESULTS+=("$1"); }

cleanup() {
  set +e
  if [[ -n "$API_PID" ]] && kill -0 "$API_PID" 2>/dev/null; then
    kill "$API_PID" 2>/dev/null || true
    wait "$API_PID" 2>/dev/null || true
  fi
  set -e
}
trap cleanup EXIT

step() { echo ""; echo "==> $1"; }
fatal() { echo "FATAL: $1" >&2; [[ -f "$API_LOG" ]] && { echo "--- API log tail ---" >&2; tail -40 "$API_LOG" >&2; }; exit 1; }

# ─────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────

psql_db() {
  # In CI (or any env exporting SMOKE_PSQL=1) use psql directly against
  # DATABASE_URL. Locally we tunnel through docker compose to avoid
  # needing the psql client on the host.
  if [[ "${SMOKE_PSQL_DIRECT:-0}" == "1" ]]; then
    psql "${DATABASE_URL?DATABASE_URL required for SMOKE_PSQL_DIRECT}" -tAc "$1" | tr -d '\r'
  else
    docker compose exec -T db psql -U gestor -d gestormilhas_dev -tAc "$1" | tr -d '\r'
  fi
}

# Generate a valid CPF (string, formatted XXX.XXX.XXX-XX) using node — no deps.
gen_cpf() {
  node -e '
    function dig(arr, len) {
      let s = 0;
      for (let i = 0; i < len; i++) s += arr[i] * (len + 1 - i);
      s = (s * 10) % 11;
      return s === 10 ? 0 : s;
    }
    const b = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
    const d1 = dig(b, 9);
    const d2 = dig([...b, d1], 10);
    const all = b.concat(d1, d2).map(String).join("");
    console.log(all.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4"));
  '
}

assert_eq() {
  local actual="$1" expected="$2" label="$3"
  if [[ "$actual" != "$expected" ]]; then
    fatal "$label: expected '$expected' got '$actual'"
  fi
}

assert_ge() {
  local actual="$1" min="$2" label="$3"
  if (( actual < min )); then
    fatal "$label: expected >= $min got $actual"
  fi
}

# ─────────────────────────────────────────────────────────────────────────
step "0. Pre-flight"
for tool in docker jq curl pnpm node; do
  command -v "$tool" >/dev/null 2>&1 || fatal "$tool not in PATH"
done
[[ -f .env ]] || fatal ".env not found at repo root"
set -a; source .env; set +a
echo "   tools OK, .env loaded"

# ─────────────────────────────────────────────────────────────────────────
if [[ "${SKIP_PHASE1:-0}" != "1" ]]; then
  step "0a. Phase 1 walking-skeleton regression gate"
  echo "   running scripts/walking-skeleton-smoke.sh (verbose tail only on failure)..."
  PHASE1_LOG="$(mktemp -t gm-p1-skel.XXXXXX.log)"
  if bash scripts/walking-skeleton-smoke.sh >"$PHASE1_LOG" 2>&1; then
    echo "   Phase 1 walking skeleton ✓ (exit 0)"
    record "✓ 0a. Phase 1 walking skeleton — no regression"
  else
    echo "--- Phase 1 log tail ---"
    tail -60 "$PHASE1_LOG"
    fatal "Phase 1 walking skeleton REGRESSED — refusing to continue"
  fi
else
  echo "==> 0a. SKIP_PHASE1=1 — skipping Phase 1 regression gate"
  record "⚠ 0a. Phase 1 regression gate SKIPPED (SKIP_PHASE1=1)"
fi

# ─────────────────────────────────────────────────────────────────────────
step "1. Boot Postgres (idempotent)"
if [[ "${SMOKE_PSQL_DIRECT:-0}" == "1" ]]; then
  # CI mode: postgres already provided by GitHub Actions services block.
  echo "   SMOKE_PSQL_DIRECT=1 — skipping docker compose up (CI mode)"
else
  docker compose up -d db >/dev/null
  echo -n "   waiting for pg_isready"
  for i in {1..30}; do
    if docker compose exec -T db pg_isready -U gestor -d gestormilhas_dev >/dev/null 2>&1; then
      echo " — ready"
      break
    fi
    echo -n "."
    sleep 1
  done
fi
record "✓ 1. Postgres healthy"

# ─────────────────────────────────────────────────────────────────────────
step "2. Migrate + seed (idempotent)"
if [[ "${SMOKE_SKIP_SETUP:-0}" == "1" ]]; then
  echo "   SMOKE_SKIP_SETUP=1 — assuming migrations + seeds already applied"
else
  pnpm --filter @gestormilhas/api exec prisma migrate deploy 2>&1 | tail -3
  pnpm db:seed 2>&1 | tail -3
fi
record "✓ 2. Migrations + seeds applied"

# ─────────────────────────────────────────────────────────────────────────
step "3. Start API (tsx) in background"
if [[ "${SMOKE_API_ALREADY_RUNNING:-0}" == "1" ]]; then
  echo "   SMOKE_API_ALREADY_RUNNING=1 — assuming API already up on $API_BASE"
  curl -fsS "$API_BASE/health" >/dev/null || fatal "expected API up but /health failed"
else
  ( cd apps/api && LOG_LEVEL=warn pnpm exec tsx src/server.ts >"$API_LOG" 2>&1 ) &
  API_PID=$!
  echo "   API PID: $API_PID — waiting for /health"
  for i in {1..40}; do
    if curl -fsS "$API_BASE/health" >/dev/null 2>&1; then
      echo "   /health 200 OK"
      break
    fi
    if ! kill -0 "$API_PID" 2>/dev/null; then
      fatal "API process died"
    fi
    sleep 0.5
  done
fi
record "✓ 3. API booted"

# ─────────────────────────────────────────────────────────────────────────
step "4. Login as acme admin → JWT"
ACME_LOGIN=$(curl -fsS -X POST "$API_BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@acme-milhas.test","password":"changeme"}')
ACME_TOKEN=$(echo "$ACME_LOGIN" | jq -r '.data.access_token')
ACME_TENANT_ID=$(echo "$ACME_LOGIN" | jq -r '.data.user.tenant.id')
[[ ${#ACME_TOKEN} -gt 20 ]] || fatal "access_token too short"
echo "   token ✓ tenant=${ACME_TENANT_ID:0:8}..."
record "✓ 4. Login acme admin"

# Login voa for cross-tenant tests later.
VOA_LOGIN=$(curl -fsS -X POST "$API_BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@voa-rede.test","password":"changeme"}')
VOA_TOKEN=$(echo "$VOA_LOGIN" | jq -r '.data.access_token')
[[ ${#VOA_TOKEN} -gt 20 ]] || fatal "voa access_token too short"

# ─────────────────────────────────────────────────────────────────────────
step "5. CLI-01/CLI-02/PAX-01 — POST /clientes (CPF gen) → titular auto-criado"
CPF_A=$(gen_cpf)
echo "   generated CPF_A=$CPF_A"

CREATE_RESP=$(curl -fsS -X POST "$API_BASE/clientes" \
  -H "Authorization: Bearer $ACME_TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"nome\":\"Smoke\",\"sobrenome\":\"Test-$(date +%s)\",\"cpf\":\"$CPF_A\",\"data_adesao\":\"2026-01-01\",\"data_nascimento\":\"1990-01-15\",\"email\":\"smoke-$(date +%s)@test.local\"}")

echo "$CREATE_RESP" | jq -e '.success == true' >/dev/null || fatal "POST /clientes envelope.success != true"
CLIENT_A_ID=$(echo "$CREATE_RESP" | jq -r '.data.cliente.id')
TITULAR_A_ID=$(echo "$CREATE_RESP" | jq -r '.data.passageiro_titular.id')
[[ "$CLIENT_A_ID" != "null" && "${#CLIENT_A_ID}" -gt 8 ]] || fatal "cliente.id missing"
[[ "$TITULAR_A_ID" != "null" && "${#TITULAR_A_ID}" -gt 8 ]] || fatal "passageiro_titular.id missing"
echo "   cliente_id=${CLIENT_A_ID:0:8}... titular_id=${TITULAR_A_ID:0:8}..."

# Verify DB: exactly 1 active titular
TITULAR_COUNT=$(psql_db "SELECT COUNT(*) FROM passageiros WHERE cliente_id='$CLIENT_A_ID' AND is_titular=true AND deleted_at IS NULL;")
assert_eq "$TITULAR_COUNT" "1" "titular count after POST /clientes"

# Audit row exists
AUDIT_CREATED=$(psql_db "SELECT COUNT(*) FROM audit_logs WHERE action='client_created' AND entity_id='$CLIENT_A_ID';")
assert_ge "$AUDIT_CREATED" "1" "audit client_created rows"
record "✓ 5. POST /clientes → 201 + titular auto-criado (PAX-01) + audit"

# ─────────────────────────────────────────────────────────────────────────
step "6. CLI-02 — GET /clientes/:id → idade derivada + cpf_masked"
GET_RESP=$(curl -fsS -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/clientes/$CLIENT_A_ID")
echo "$GET_RESP" | jq -e '.success == true and .data.cliente.cpf_masked != null and (.data.cliente.idade | type == "number") and .data.cliente.idade > 0' >/dev/null \
  || fatal "GET /clientes/:id missing cpf_masked or idade > 0"
IDADE=$(echo "$GET_RESP" | jq -r '.data.cliente.idade')
echo "   cpf_masked + idade=$IDADE ✓"

# CLI-02 prova: 'idade' column does NOT exist in clientes table.
IDADE_COL=$(psql_db "SELECT COUNT(*) FROM information_schema.columns WHERE table_name='clientes' AND column_name='idade';")
assert_eq "$IDADE_COL" "0" "clientes.idade column must not exist (derived only)"
record "✓ 6. CLI-02: idade derivada presente; coluna idade não existe"

# ─────────────────────────────────────────────────────────────────────────
step "7. PAX-02 — GET /clientes/:id/passageiros → 1 titular"
LIST_PAX=$(curl -fsS -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/clientes/$CLIENT_A_ID/passageiros")
PAX_TOTAL=$(echo "$LIST_PAX" | jq -r '.data.total')
PAX_TITULAR=$(echo "$LIST_PAX" | jq -r '[.data.items[] | select(.is_titular == true)] | length')
assert_eq "$PAX_TOTAL" "1" "passageiros total"
assert_eq "$PAX_TITULAR" "1" "titular count"
record "✓ 7. PAX-02: listagem passageiros (1 titular)"

# ─────────────────────────────────────────────────────────────────────────
step "8. PAX-02 — POST passageiro familiar"
ADD_PAX=$(curl -fsS -X POST "$API_BASE/clientes/$CLIENT_A_ID/passageiros" \
  -H "Authorization: Bearer $ACME_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"nome":"Familiar","sobrenome":"Smoke","parentesco":"filho","data_nascimento":"2015-03-10"}')
echo "$ADD_PAX" | jq -e '.success == true and .data.passageiro.is_titular == false' >/dev/null \
  || fatal "POST passageiro: expected success + is_titular=false"
FAMILIAR_ID=$(echo "$ADD_PAX" | jq -r '.data.passageiro.id')
LIST2=$(curl -fsS -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/clientes/$CLIENT_A_ID/passageiros")
assert_eq "$(echo "$LIST2" | jq -r '.data.total')" "2" "passageiros total após add"
record "✓ 8. PAX-02: familiar adicionado (total=2)"

# ─────────────────────────────────────────────────────────────────────────
step "9. CLI-01 — PATCH /clientes/:id (update email)"
NEW_EMAIL="updated-$(date +%s)@test.local"
PATCH_RESP=$(curl -fsS -X PATCH "$API_BASE/clientes/$CLIENT_A_ID" \
  -H "Authorization: Bearer $ACME_TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$NEW_EMAIL\"}")
echo "$PATCH_RESP" | jq -e --arg e "$NEW_EMAIL" '.success == true and ((.data.email == $e) or (.data.cliente.email == $e))' >/dev/null \
  || fatal "PATCH email did not update"
AUDIT_UPDATED=$(psql_db "SELECT COUNT(*) FROM audit_logs WHERE action='client_updated' AND entity_id='$CLIENT_A_ID';")
assert_ge "$AUDIT_UPDATED" "1" "audit client_updated rows"
record "✓ 9. CLI-01: PATCH email + audit client_updated"

# ─────────────────────────────────────────────────────────────────────────
step "10. CLI-04 — GET /clientes/:id/historico → { items: [], has_more: false }"
HIST=$(curl -fsS -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/clientes/$CLIENT_A_ID/historico")
echo "$HIST" | jq -e '.success == true and (.data.items | length) == 0 and .data.has_more == false' >/dev/null \
  || fatal "historico shape wrong"
record "✓ 10. CLI-04: historico contrato { items:[], has_more:false }"

# ─────────────────────────────────────────────────────────────────────────
step "11. CLI-03 — DELETE /clientes/:id (cascade soft-delete passageiros)"
DEL_RESP=$(curl -fsS -X DELETE -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/clientes/$CLIENT_A_ID")
echo "$DEL_RESP" | jq -e '.success == true' >/dev/null || fatal "DELETE /clientes failed"

# All passageiros archived
ACTIVE_PAX=$(psql_db "SELECT COUNT(*) FROM passageiros WHERE cliente_id='$CLIENT_A_ID' AND deleted_at IS NULL;")
ARCH_PAX=$(psql_db "SELECT COUNT(*) FROM passageiros WHERE cliente_id='$CLIENT_A_ID' AND deleted_at IS NOT NULL;")
assert_eq "$ACTIVE_PAX" "0" "active passageiros após cascade"
assert_eq "$ARCH_PAX" "2" "archived passageiros após cascade"

# Default list: cliente sumiu
LIST_ACTIVE=$(curl -fsS -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/clientes?pageSize=100")
LIST_HAS_A=$(echo "$LIST_ACTIVE" | jq -r --arg id "$CLIENT_A_ID" '[.data.items[] | select(.id == $id)] | length')
assert_eq "$LIST_HAS_A" "0" "cliente arquivado deve sumir do default list"

# include_archived=true (admin) → aparece
LIST_ARCH=$(curl -fsS -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/clientes?include_archived=true&pageSize=100")
LIST_HAS_A2=$(echo "$LIST_ARCH" | jq -r --arg id "$CLIENT_A_ID" '[.data.items[] | select(.id == $id)] | length')
assert_eq "$LIST_HAS_A2" "1" "cliente arquivado deve aparecer com include_archived=true"

AUDIT_ARCH=$(psql_db "SELECT COUNT(*) FROM audit_logs WHERE action='client_archived' AND entity_id='$CLIENT_A_ID';")
assert_ge "$AUDIT_ARCH" "1" "audit client_archived"
record "✓ 11. CLI-03: DELETE cascade + include_archived + audit"

# ─────────────────────────────────────────────────────────────────────────
step "12. CLI-03 — POST /clientes/:id/restore (cascade restore)"
REST_RESP=$(curl -fsS -X POST -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/clientes/$CLIENT_A_ID/restore")
echo "$REST_RESP" | jq -e '.success == true' >/dev/null || fatal "restore failed"
ACTIVE_PAX2=$(psql_db "SELECT COUNT(*) FROM passageiros WHERE cliente_id='$CLIENT_A_ID' AND deleted_at IS NULL;")
assert_eq "$ACTIVE_PAX2" "2" "passageiros voltam ativos após restore"
AUDIT_RES=$(psql_db "SELECT COUNT(*) FROM audit_logs WHERE action='client_restored' AND entity_id='$CLIENT_A_ID';")
assert_ge "$AUDIT_RES" "1" "audit client_restored"
record "✓ 12. CLI-03: restore cascade + audit"

# ─────────────────────────────────────────────────────────────────────────
step "13. CLI-05 — POST /onboarding/links → token + URL + QR"
LINK_RESP=$(curl -fsS -X POST -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/onboarding/links")
echo "$LINK_RESP" | jq -e '.success == true and .data.token != null and .data.url != null and .data.qr_code_base64 != null' >/dev/null \
  || fatal "POST /onboarding/links missing token/url/qr_code_base64"
TOKEN_1=$(echo "$LINK_RESP" | jq -r '.data.token')
echo "   token len: ${#TOKEN_1}, url prefix: $(echo "$LINK_RESP" | jq -r '.data.url' | cut -c1-40)"
record "✓ 13. CLI-05: link gerado com token + URL + QR"

# ─────────────────────────────────────────────────────────────────────────
step "14. CLI-05 — GET /public/onboarding/:token (SEM auth) → schema + status enviado"
PUB_GET=$(curl -fsS "$API_BASE/public/onboarding/$TOKEN_1")
echo "$PUB_GET" | jq -e '.success == true and .data.status == "enviado" and .data.schema != null' >/dev/null \
  || fatal "public GET missing schema/status"
record "✓ 14. CLI-05: GET público (sem auth) → schema + status=enviado"

# ─────────────────────────────────────────────────────────────────────────
step "15. SEC-04 — POST /public/onboarding/:token (LGPD server-side capture)"
CPF_B=$(gen_cpf)
PUB_PAYLOAD=$(cat <<EOF
{
  "dados_pessoais": {
    "nome": "Onboarding",
    "sobrenome": "Smoke",
    "cpf": "$CPF_B",
    "data_nascimento": "1992-07-22",
    "email": "onb-$(date +%s)@test.local",
    "telefone": "11999998888"
  },
  "passaporte": { "numero": "AB987654", "validade": "2030-12-31" },
  "passageiros": [
    { "nome": "Familiar2", "sobrenome": "Onb", "parentesco": "esposa" }
  ],
  "programas_declarados": ["Smiles", "LATAM Pass"],
  "aceite_lgpd": { "aceito": true }
}
EOF
)
PUB_POST=$(curl -fsS -X POST "$API_BASE/public/onboarding/$TOKEN_1" \
  -H 'Content-Type: application/json' \
  -d "$PUB_PAYLOAD")
echo "$PUB_POST" | jq -e '.success == true and .data.ok == true and .data.form_id != null' >/dev/null \
  || fatal "public POST envelope wrong"
FORM_1_ID=$(echo "$PUB_POST" | jq -r '.data.form_id')
echo "   form_id=${FORM_1_ID:0:8}..."

# LGPD captured server-side (ip/ua/timestamp not null)
LGPD_CHECK=$(psql_db "SELECT (lgpd_aceite_em IS NOT NULL)::int || ':' || (lgpd_aceite_ip IS NOT NULL)::int || ':' || (lgpd_aceite_user_agent IS NOT NULL)::int FROM formularios_onboarding WHERE token='$TOKEN_1';")
assert_eq "$LGPD_CHECK" "1:1:1" "LGPD captura server-side (em:ip:ua)"

# audit row with user_id null
AUDIT_SUB=$(psql_db "SELECT COUNT(*) FROM audit_logs WHERE action='onboarding_submitted' AND user_id IS NULL AND entity_id='$FORM_1_ID';")
assert_ge "$AUDIT_SUB" "1" "audit onboarding_submitted (user_id NULL)"
record "✓ 15. SEC-04: LGPD server-side capture + audit user_id=null"

# ─────────────────────────────────────────────────────────────────────────
step "16. Replay block — POST mesmo token → 410 FORM_GONE"
HTTP_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API_BASE/public/onboarding/$TOKEN_1" \
  -H 'Content-Type: application/json' \
  -d "$PUB_PAYLOAD")
assert_eq "$HTTP_CODE" "410" "replay submit deve retornar 410"
record "✓ 16. Replay público bloqueado (410 FORM_GONE)"

# ─────────────────────────────────────────────────────────────────────────
step "17. CLI-06 — GET /onboarding/respostas?status=respondido inclui submissão"
LIST_RESP=$(curl -fsS -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/onboarding/respostas?status=respondido&pageSize=50")
HAS_FORM=$(echo "$LIST_RESP" | jq -r --arg id "$FORM_1_ID" '[.data.items[] | select(.id == $id)] | length')
assert_eq "$HAS_FORM" "1" "submissão deve aparecer em status=respondido"
record "✓ 17. CLI-06: listagem respondidos contém submissão"

# ─────────────────────────────────────────────────────────────────────────
step "18. CLI-06 — POST /onboarding/:id/importar → cliente criado + audit"
IMP_RESP=$(curl -fsS -X POST -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/onboarding/$FORM_1_ID/importar")
echo "$IMP_RESP" | jq -e '.success == true and .data.cliente_id != null' >/dev/null \
  || fatal "importar resposta inválida"
IMPORTED_CLI_ID=$(echo "$IMP_RESP" | jq -r '.data.cliente_id')
CREATED_FLAG=$(echo "$IMP_RESP" | jq -r '.data.created')
echo "   cliente_id=${IMPORTED_CLI_ID:0:8}... created=$CREATED_FLAG"
assert_eq "$CREATED_FLAG" "true" "primeiro import deve ter created=true"

# Status do formulário muda para importado
FORM_STATUS=$(psql_db "SELECT status FROM formularios_onboarding WHERE id='$FORM_1_ID';")
assert_eq "$FORM_STATUS" "importado" "status do form após importar"
AUDIT_IMP=$(psql_db "SELECT COUNT(*) FROM audit_logs WHERE action='onboarding_imported' AND entity_id='$FORM_1_ID';")
assert_ge "$AUDIT_IMP" "1" "audit onboarding_imported"
record "✓ 18. CLI-06: import cria cliente + audit"

# ─────────────────────────────────────────────────────────────────────────
step "19. CLI-06 — Re-import mesmo form → 409 INVALID_STATE_TRANSITION (idempotência)"
HTTP_CODE2=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/onboarding/$FORM_1_ID/importar")
assert_eq "$HTTP_CODE2" "409" "re-import deve ser 409"
record "✓ 19. CLI-06: re-import bloqueado (409 INVALID_STATE_TRANSITION)"

# ─────────────────────────────────────────────────────────────────────────
step "20. CLI-06 — Idempotência por CPF (form 2 + mesmo CPF → reuse cliente)"
LINK2_RESP=$(curl -fsS -X POST -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/onboarding/links")
TOKEN_2=$(echo "$LINK2_RESP" | jq -r '.data.token')

# Submit form 2 with the SAME CPF_B (already imported as IMPORTED_CLI_ID)
PUB_PAYLOAD2=$(echo "$PUB_PAYLOAD" | jq '.dados_pessoais.email = "onb2-'$(date +%s)'@test.local"')
curl -fsS -X POST "$API_BASE/public/onboarding/$TOKEN_2" \
  -H 'Content-Type: application/json' -d "$PUB_PAYLOAD2" >/dev/null

# Find form2 id
FORM_2_ID=$(psql_db "SELECT id FROM formularios_onboarding WHERE token='$TOKEN_2';")

IMP2_RESP=$(curl -fsS -X POST -H "Authorization: Bearer $ACME_TOKEN" "$API_BASE/onboarding/$FORM_2_ID/importar")
RE_CLI=$(echo "$IMP2_RESP" | jq -r '.data.cliente_id')
RE_CREATED=$(echo "$IMP2_RESP" | jq -r '.data.created')
assert_eq "$RE_CLI" "$IMPORTED_CLI_ID" "cpf_hash upsert deve reusar cliente"
assert_eq "$RE_CREATED" "false" "created deve ser false no reuse"
record "✓ 20. CLI-06: idempotência por CPF (cliente reaproveitado)"

# ─────────────────────────────────────────────────────────────────────────
step "21. Cross-tenant block — voa tenant tenta GET cliente de acme"
HTTP_XT=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $VOA_TOKEN" "$API_BASE/clientes/$IMPORTED_CLI_ID")
[[ "$HTTP_XT" == "403" || "$HTTP_XT" == "404" ]] || fatal "cross-tenant esperado 403/404, got $HTTP_XT"
AUDIT_XT=$(psql_db "SELECT COUNT(*) FROM audit_logs WHERE action='cross_tenant_block' AND created_at > NOW() - INTERVAL '5 minutes';")
assert_ge "$AUDIT_XT" "1" "audit cross_tenant_block recente"
record "✓ 21. Cross-tenant block (HTTP $HTTP_XT) + audit recente"

# ─────────────────────────────────────────────────────────────────────────
step "22. Audit coverage — todas as actions da Phase 2 presentes"
ACTIONS_COUNT=$(psql_db "SELECT COUNT(DISTINCT action) FROM audit_logs WHERE action IN ('client_created','client_updated','client_archived','client_restored','passageiro_created','onboarding_link_created','onboarding_submitted','onboarding_imported');")
assert_ge "$ACTIONS_COUNT" "8" "distinct Phase 2 audit actions"
record "✓ 22. Audit coverage: $ACTIONS_COUNT/8 distinct actions"

# ─────────────────────────────────────────────────────────────────────────
step "23. PII redaction — logs do API NÃO contêm CPF nu"
# Match either formatted "XXX.XXX.XXX-XX" or 11 consecutive digits.
if grep -E '[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}|"cpf":"[0-9]{11}"' "$API_LOG" >/dev/null 2>&1; then
  echo "FATAL: CPF nu encontrado nos logs do API ($API_LOG):"
  grep -nE '[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}|"cpf":"[0-9]{11}"' "$API_LOG" | head -5
  exit 1
fi
record "✓ 23. PII redaction: 0 CPFs nus em logs"

# ─────────────────────────────────────────────────────────────────────────
step "24. Tear down — stop API"
kill "$API_PID" 2>/dev/null || true
wait "$API_PID" 2>/dev/null || true
API_PID=""

# ─────────────────────────────────────────────────────────────────────────
echo ""
echo "════════════════════════════════════════════════════════════════════"
echo "  PHASE 2 SMOKE — RESULT"
echo "════════════════════════════════════════════════════════════════════"
for line in "${RESULTS[@]}"; do
  echo "  $line"
done
echo "════════════════════════════════════════════════════════════════════"
echo ""
echo "ALL PHASE 2 SUCCESS CRITERIA MET ✓"
echo ""
echo "  SC1 (CLI-01/02/04)  — Cliente CRUD + idade derivada + historico ✓"
echo "  SC2 (PAX-01/02/03)  — Titular auto + familiar add + lista canônica ✓"
echo "  SC3 (CLI-03)        — Archive cascade + restore cascade + audit  ✓"
echo "  SC4 (CLI-05/SEC-04) — Link + QR + público + LGPD server-side    ✓"
echo "  SC5 (CLI-06)        — Import + idempotência (state + cpf_hash)  ✓"
echo ""
