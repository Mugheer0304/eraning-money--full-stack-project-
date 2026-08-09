#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# E2E smoke test for the CreatorPulse API.
# Requires: dev infra running (docker compose -f docker-compose.dev.yml up -d)
#           and the DB migrated (make migrate).
# ─────────────────────────────────────────────────────────────
set -u

ROOT="$(dirname "$0")/.."
cd "$ROOT/server"
BASE="http://localhost:8080"
LOG="$(mktemp)"
PASS=0
FAIL=0

# Idempotency: drop any user left by a previous run.
node "$ROOT/scripts/cleanup-smoke-user.js" 2>/dev/null || true

node dist/server/src/index.js >"$LOG" 2>&1 &
SERVER_PID=$!
trap 'kill $SERVER_PID 2>/dev/null' EXIT

check() {
  local name="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    PASS=$((PASS + 1)); echo "  ✓ $name"
  else
    FAIL=$((FAIL + 1)); echo "  ✗ $name — expected [$expected] got [$actual]"
  fi
}

echo "── waiting for API to boot ──"
for i in $(seq 1 30); do
  if curl -sf "$BASE/api/health" >/dev/null 2>&1; then break; fi
  sleep 1
done

HEALTH=$(curl -s "$BASE/api/health")
check "health endpoint" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/health")"
echo "$HEALTH" | grep -q '"ok":true' && echo "  ✓ health payload ok" || { echo "  ✗ health payload"; FAIL=$((FAIL+1)); }

echo "── auth flow ──"
# Register
REG=$(curl -s -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d '{"email":"smoke@test.local","name":"Smoke Tester","password":"password123"}')
echo "$REG" | grep -q '"id"' && echo "  ✓ register" || { echo "  ✗ register: $REG"; FAIL=$((FAIL+1)); }

# Duplicate register must 409
check "duplicate register rejected (409)" "409" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' -d '{"email":"smoke@test.local","name":"Smoke Tester","password":"password123"}')"

# Weak password must 400
check "weak password rejected (400)" "400" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' -d '{"email":"x@test.local","name":"X","password":"short"}')"

# Login
LOGIN=$(curl -s -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' -d '{"email":"smoke@test.local","password":"password123"}')
ACCESS=$(echo "$LOGIN" | sed -n 's/.*"accessToken":"\([^"]*\)".*/\1/p')
REFRESH=$(echo "$LOGIN" | sed -n 's/.*"refreshToken":"\([^"]*\)".*/\1/p')
[ -n "$ACCESS" ] && echo "  ✓ login issues tokens" || { echo "  ✗ login failed: $LOGIN"; FAIL=$((FAIL+1)); }

# Wrong password → 401
check "wrong password rejected (401)" "401" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' -d '{"email":"smoke@test.local","password":"wrongpass"}')"

# Me
check "GET /auth/me (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/auth/me" -H "Authorization: Bearer $ACCESS")"
check "no token rejected (401)" "401" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/auth/me")"

# Refresh rotation
NEW=$(curl -s -X POST "$BASE/api/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$REFRESH\"}")
NEW_ACCESS=$(echo "$NEW" | sed -n 's/.*"accessToken":"\([^"]*\)".*/\1/p')
[ -n "$NEW_ACCESS" ] && echo "  ✓ refresh rotates tokens" || { echo "  ✗ refresh failed: $NEW"; FAIL=$((FAIL+1)); }
ACCESS="$NEW_ACCESS"

echo "── platform & data endpoints ──"
check "platforms status (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/platforms" -H "Authorization: Bearer $ACCESS")"
check "sync (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/platforms/sync" -H "Authorization: Bearer $ACCESS")"
check "metrics overview (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/metrics/overview?rangeDays=30" -H "Authorization: Bearer $ACCESS")"
check "metrics trends (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/metrics/trends?rangeDays=30" -H "Authorization: Bearer $ACCESS")"
check "earnings summary (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/earnings/summary?rangeDays=30" -H "Authorization: Bearer $ACCESS")"
check "earnings list (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/earnings?page=1&pageSize=10" -H "Authorization: Bearer $ACCESS")"
check "records (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/records?page=1&pageSize=10" -H "Authorization: Bearer $ACCESS")"
check "records date-range (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/records/date-range" -H "Authorization: Bearer $ACCESS")"

echo "── reports ──"
CSV=$(curl -s -D - "$BASE/api/reports?format=csv&scope=all" -H "Authorization: Bearer $ACCESS" -o /tmp/smoke.csv)
echo "$CSV" | grep -qi 'text/csv' && echo "  ✓ CSV content-type" || { echo "  ✗ CSV content-type missing"; FAIL=$((FAIL+1)); }
head -c 3 /tmp/smoke.csv | grep -q $'\xef\xbb\xbf' && echo "  ✓ CSV has UTF-8 BOM" || { echo "  ✗ CSV BOM missing"; FAIL=$((FAIL+1)); }
PDF=$(curl -s -D - "$BASE/api/reports?format=pdf&scope=earnings" -H "Authorization: Bearer $ACCESS" -o /tmp/smoke.pdf)
echo "$PDF" | grep -qi 'application/pdf' && echo "  ✓ PDF content-type" || { echo "  ✗ PDF content-type missing"; FAIL=$((FAIL+1)); }
head -c 4 /tmp/smoke.pdf | grep -q '%PDF' && echo "  ✓ PDF magic header" || { echo "  ✗ PDF magic header missing"; FAIL=$((FAIL+1)); }
check "report invalid scope (400)" "400" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/reports?format=csv&scope=bogus" -H "Authorization: Bearer $ACCESS")"

echo "── chat ──"
CONV=$(curl -s -X POST "$BASE/api/chat/conversations" -H "Authorization: Bearer $ACCESS")
CONV_ID=$(echo "$CONV" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
[ -n "$CONV_ID" ] && echo "  ✓ conversation created" || { echo "  ✗ conversation create: $CONV"; FAIL=$((FAIL+1)); }
MSG=$(curl -s -X POST "$BASE/api/chat/conversations/$CONV_ID/messages" -H "Authorization: Bearer $ACCESS" -H 'Content-Type: application/json' -d '{"body":"Hello admin, this is a smoke test"}')
echo "$MSG" | grep -q '"id"' && echo "  ✓ message sent" || { echo "  ✗ message send: $MSG"; FAIL=$((FAIL+1)); }
check "messages list (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/chat/conversations/$CONV_ID/messages" -H "Authorization: Bearer $ACCESS")"
check "conversation list (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/chat/conversations" -H "Authorization: Bearer $ACCESS")"
check "mark read (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/chat/conversations/$CONV_ID/read" -H "Authorization: Bearer $ACCESS")"
check "empty message rejected (400)" "400" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/chat/conversations/$CONV_ID/messages" -H "Authorization: Bearer $ACCESS" -H 'Content-Type: application/json' -d '{"body":"   "}')"

echo "── oauth callbacks (public, no token) ──"
check "google callback redirects without token (302)" "302" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/platforms/google/callback")"
check "meta callback redirects without token (302)" "302" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/platforms/meta/callback")"

# A conversation close attempt on someone else's conversation must fail for a regular user.
check "user cannot close unknown conversation (404)" "404" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/chat/conversations/does-not-exist/status" -H "Authorization: Bearer $ACCESS" -H 'Content-Type: application/json' -d '{"status":"CLOSED"}')"

check "rate-limited endpoint responds fast (401 on bad token)" "401" "$(curl -s -o /dev/null -w '%{http_code}' -m 5 -X POST "$BASE/api/auth/refresh" -H 'Content-Type: application/json' -d '{"refreshToken":"invalid"}')"

echo "── admin guards ──"
check "admin stats blocked for user (403)" "403" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/admin/stats" -H "Authorization: Bearer $ACCESS")"
check "admin users blocked for user (403)" "403" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/admin/users" -H "Authorization: Bearer $ACCESS")"
check "unknown route (404)" "404" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/does-not-exist")"

echo "── logout ──"
check "logout (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/auth/logout" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$REFRESH\"}")"
check "used refresh token rejected (401)" "401" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$REFRESH\"}")"

echo ""
echo "═══════════════════════════════════════════"
echo "  SMOKE TEST: $PASS passed, $FAIL failed"
echo "═══════════════════════════════════════════"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
