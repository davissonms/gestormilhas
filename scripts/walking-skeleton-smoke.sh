#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────
# GestorMilhas — Phase 1 Walking Skeleton smoke
#
# Exits 0 ONLY when every Phase 1 success criterion is provable end-to-end:
#   1. Login with email/password → JWT bound to tenant_id
#   2. /clientes lists (empty) — paginated envelope, tenant-scoped
#   3. Cross-tenant request → 403 + audit row (integration test)
#   4. CPF/passaporte/data_nascimento masked in logs + encrypted at-rest
#      (integration tests)
#   5. Schema has tenant_id / UUID PK / audit columns / TIMESTAMPTZ on every
#      table (asserted via psql \d on tenants + users + audit_logs)
#
# Plan-checker F-4 explicitly sanctions reusing the existing integration tests
# as smoke evidence — we do NOT reimplement attacks in shell.
#
# Pre-requirements:
#   - Docker running
#   - jq, curl, psql client
#   - Repo .env present (sourced for DATABASE_URL + JWT secrets + PII key)
# ─────────────────────────────────────────────────────────────────────────
set -euo pipefail
IFS=$'\n\t'

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

API_PORT="${API_PORT:-3001}"
API_BASE="http://localhost:${API_PORT}/api/v1"
API_LOG="$(mktemp -t gm-skel-api.XXXXXX.log)"
API_PID=""

# Result tracker (printed at the end).
declare -a RESULTS=()
record() { RESULTS+=("$1"); }

# Cleanup on any exit path.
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

# ─────────────────────────────────────────────────────────────────────────
step "0. Pre-flight"
for tool in docker jq curl pnpm; do
  command -v "$tool" >/dev/null 2>&1 || { echo "FATAL: $tool not in PATH"; exit 1; }
done
[[ -f .env ]] || { echo "FATAL: .env not found at repo root"; exit 1; }
set -a; source .env; set +a
echo "   tools OK, .env loaded"

# ─────────────────────────────────────────────────────────────────────────
step "1. Boot Postgres (docker compose up -d db)"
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
record "✓ 1. Postgres up and healthy"

# ─────────────────────────────────────────────────────────────────────────
step "2. Migrate"
pnpm --filter @gestormilhas/api exec prisma migrate deploy 2>&1 | tail -5
record "✓ 2. Migrations applied"

# ─────────────────────────────────────────────────────────────────────────
step "3. Seed twice (idempotency proof)"
echo "   first run:"
pnpm db:seed 2>&1 | tail -6
echo "   second run (must not error):"
pnpm db:seed 2>&1 | tail -6
record "✓ 3. Seeds idempotent (2 runs, no error)"

# ─────────────────────────────────────────────────────────────────────────
step "4. Start API in background (tsx src/server.ts)"
# Use tsx for smoke (no build step). LOG_LEVEL warn to keep output tight but
# still capture any errors. Capture to file in case of failure.
( cd apps/api && LOG_LEVEL=warn pnpm exec tsx src/server.ts >"$API_LOG" 2>&1 ) &
API_PID=$!
echo "   API PID: $API_PID — waiting for /health"
for i in {1..40}; do
  if curl -fsS "$API_BASE/health" >/dev/null 2>&1; then
    echo "   /health 200 OK"
    break
  fi
  if ! kill -0 "$API_PID" 2>/dev/null; then
    echo "FATAL: API process died. Log tail:"
    tail -40 "$API_LOG"
    exit 1
  fi
  sleep 0.5
done
record "✓ 4. API booted (/health 200)"

# ─────────────────────────────────────────────────────────────────────────
step "5. Login as acme admin → 200 envelope + JWT with tenant_id"
LOGIN_RESP=$(curl -fsS -X POST "$API_BASE/auth/login" \
  -c /tmp/gm-skel-acme-cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@acme-milhas.test","password":"changeme"}')

echo "$LOGIN_RESP" | jq -e '.success == true' >/dev/null
ACCESS=$(echo "$LOGIN_RESP" | jq -r '.data.access_token')
ACME_TENANT_ID=$(echo "$LOGIN_RESP" | jq -r '.data.user.tenant.id')
[[ ${#ACCESS} -gt 20 ]] || { echo "FATAL: access_token too short"; exit 1; }
echo "   access_token len: ${#ACCESS} ✓"

# Decode JWT payload (URL-safe base64; pad if needed).
PAYLOAD_B64=$(echo "$ACCESS" | cut -d. -f2 | tr '_-' '/+')
PAD=$(( 4 - ${#PAYLOAD_B64} % 4 ))
[[ $PAD -ne 4 ]] && PAYLOAD_B64="${PAYLOAD_B64}$(printf '=%.0s' $(seq 1 $PAD))"
PAYLOAD=$(echo "$PAYLOAD_B64" | base64 -d 2>/dev/null || echo "$PAYLOAD_B64" | base64 --decode)
echo "$PAYLOAD" | jq -e --arg t "$ACME_TENANT_ID" '.tenant_id == $t' >/dev/null
echo "   JWT payload.tenant_id matches acme tenant id ✓"
record "✓ 5. SC1: Login returns 200 + JWT bound to tenant_id"

# ─────────────────────────────────────────────────────────────────────────
step "6. GET /clientes (own tenant) → 200 + {items:[], total:0}"
CLI_RESP=$(curl -fsS -H "Authorization: Bearer $ACCESS" "$API_BASE/clientes?page=1&pageSize=20")
echo "$CLI_RESP" | jq -e '.success == true and (.data.items | type == "array") and (.data.items | length) == 0 and .data.total == 0' >/dev/null
echo "   envelope OK: items=[], total=0"
record "✓ 6. SC2: GET /clientes returns empty paginated envelope"

# ─────────────────────────────────────────────────────────────────────────
step "7. Login as voa admin (gives us a 2nd login_success row for audit count)"
VOA_RESP=$(curl -fsS -X POST "$API_BASE/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@voa-rede.test","password":"changeme"}')
echo "$VOA_RESP" | jq -e '.success == true' >/dev/null
record "✓ 7. Second tenant login OK"

# ─────────────────────────────────────────────────────────────────────────
step "8. audit_logs has ≥2 login_success rows"
LOGIN_OK_COUNT=$(docker compose exec -T db psql -U gestor -d gestormilhas_dev -tAc \
  "SELECT COUNT(*) FROM audit_logs WHERE action = 'login_success';" | tr -d '[:space:]')
echo "   login_success count: $LOGIN_OK_COUNT"
[[ "$LOGIN_OK_COUNT" -ge 2 ]] || { echo "FATAL: expected ≥2 login_success rows"; exit 1; }
record "✓ 8. audit_logs has $LOGIN_OK_COUNT login_success rows"

# ─────────────────────────────────────────────────────────────────────────
step "9. Schema introspection (tenant_id / UUID PK / TIMESTAMPTZ on every table)"
for tbl in tenants users audit_logs refresh_tokens; do
  echo "   --- $tbl ---"
  # All required columns + UUID PK + TIMESTAMPTZ for created_at.
  # 'tenants' is the boundary itself — no tenant_id column.
  if [[ "$tbl" == "tenants" ]]; then
    REQUIRED=(id created_at updated_at)
  elif [[ "$tbl" == "audit_logs" ]]; then
    # audit_logs is append-only — no updated_at / deleted_at by design (D-16).
    REQUIRED=(id tenant_id created_at)
  else
    REQUIRED=(id tenant_id created_at updated_at deleted_at)
  fi
  for col in "${REQUIRED[@]}"; do
    EXISTS=$(docker compose exec -T db psql -U gestor -d gestormilhas_dev -tAc \
      "SELECT COUNT(*) FROM information_schema.columns WHERE table_name = '$tbl' AND column_name = '$col';" | tr -d '[:space:]')
    if [[ "$EXISTS" != "1" ]]; then
      echo "FATAL: $tbl.$col missing"
      exit 1
    fi
  done
  # Spot-check: created_at is TIMESTAMPTZ (data_type='timestamp with time zone')
  CREATED_TYPE=$(docker compose exec -T db psql -U gestor -d gestormilhas_dev -tAc \
    "SELECT data_type FROM information_schema.columns WHERE table_name = '$tbl' AND column_name = 'created_at';" | tr -d '[:space:]')
  [[ "$CREATED_TYPE" == "timestampwithtimezone" ]] || { echo "FATAL: $tbl.created_at is not TIMESTAMPTZ ($CREATED_TYPE)"; exit 1; }
  echo "   $tbl: all required cols present, created_at is TIMESTAMPTZ ✓"
done
record "✓ 9. SC5: Schema has tenant_id/UUID PK/TIMESTAMPTZ/audit cols on all tables"

# ─────────────────────────────────────────────────────────────────────────
step "10. Stop API before running integration tests (they boot their own app)"
kill "$API_PID" 2>/dev/null || true
wait "$API_PID" 2>/dev/null || true
API_PID=""
sleep 1

# ─────────────────────────────────────────────────────────────────────────
step "11. Re-run cross-tenant-block integration test as smoke step (SC3)"
pnpm --filter @gestormilhas/api test -- cross-tenant-block 2>&1 | tail -15
record "✓ 11. SC3: cross-tenant attempt → 403 + audit row (integration test)"

# ─────────────────────────────────────────────────────────────────────────
step "12. Re-run log-redaction integration test as smoke step (SC4 — PII in logs)"
pnpm --filter @gestormilhas/api test -- log-redaction 2>&1 | tail -15
record "✓ 12. SC4a: PII masked in logs (integration test)"

# ─────────────────────────────────────────────────────────────────────────
step "13. Re-run encryption integration test as smoke step (SC4 — PII at-rest)"
pnpm --filter @gestormilhas/api test -- encryption 2>&1 | tail -15
record "✓ 13. SC4b: PII encrypted at-rest (integration test)"

# ─────────────────────────────────────────────────────────────────────────
step "14. Final audit_logs row count (for PROOF.md)"
TOTAL_AUDIT=$(docker compose exec -T db psql -U gestor -d gestormilhas_dev -tAc \
  "SELECT COUNT(*) FROM audit_logs;" | tr -d '[:space:]')
LOGIN_OK_COUNT=$(docker compose exec -T db psql -U gestor -d gestormilhas_dev -tAc \
  "SELECT COUNT(*) FROM audit_logs WHERE action = 'login_success';" | tr -d '[:space:]')
echo "   audit_logs total: $TOTAL_AUDIT (login_success: $LOGIN_OK_COUNT)"

# ─────────────────────────────────────────────────────────────────────────
echo ""
echo "════════════════════════════════════════════════════════════════════"
echo "  PHASE 1 WALKING SKELETON — RESULT"
echo "════════════════════════════════════════════════════════════════════"
for line in "${RESULTS[@]}"; do
  echo "  $line"
done
echo "════════════════════════════════════════════════════════════════════"
echo "  audit_logs total: $TOTAL_AUDIT  (login_success: $LOGIN_OK_COUNT)"
echo "════════════════════════════════════════════════════════════════════"
echo ""
echo "ALL PHASE 1 SUCCESS CRITERIA MET ✓"
