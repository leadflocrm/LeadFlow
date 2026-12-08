#!/usr/bin/env bash
# ─── LeadFlow API Test Suite ─────────────────────────────────────────────────
# Usage: bash scripts/test-api.sh [BASE_URL]
# Default: http://localhost:5050
#
# Prerequisites: curl, jq
# Set TEST_TOKEN to a valid Supabase JWT before running:
#   export TEST_TOKEN="eyJhbGci..."
# ──────────────────────────────────────────────────────────────────────────────

BASE="${1:-http://localhost:5050}"
TOKEN="${TEST_TOKEN:-}"
PASS=0; FAIL=0

GREEN='\033[0;32m'; RED='\033[0;31m'; YELLOW='\033[1;33m'; NC='\033[0m'

ok()   { echo -e "${GREEN}  PASS${NC} $1"; ((PASS++)); }
fail() { echo -e "${RED}  FAIL${NC} $1 — $2"; ((FAIL++)); }
head() { echo -e "\n${YELLOW}▶ $1${NC}"; }

assert_status() {
  local label="$1" expected="$2" actual="$3"
  [[ "$actual" == "$expected" ]] && ok "$label" || fail "$label" "expected $expected, got $actual"
}

auth_header() {
  [[ -n "$TOKEN" ]] && echo "-H \"Authorization: Bearer $TOKEN\"" || echo ""
}

# ─── Health ───────────────────────────────────────────────────────────────────
head "Health Check"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/health")
assert_status "GET /health returns 200" "200" "$STATUS"

BODY=$(curl -s "$BASE/health")
echo "$BODY" | jq -e '.status == "ok"' > /dev/null && ok "Health body has status:ok" || fail "Health body" "unexpected: $BODY"

# ─── Auth ─────────────────────────────────────────────────────────────────────
head "Auth — Rate limiting (expect 20 req/15min window)"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"notexist@x.com","password":"wrongpass"}')
[[ "$STATUS" == "400" || "$STATUS" == "401" ]] && ok "POST /api/auth/login bad creds → 400/401" || fail "POST /api/auth/login" "got $STATUS"

# ─── Unauthenticated access should be blocked ─────────────────────────────────
head "Authorization Guard"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/campaigns")
assert_status "GET /api/campaigns without token → 401" "401" "$STATUS"

STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/leads")
assert_status "GET /api/leads without token → 401" "401" "$STATUS"

STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/settings/meta")
assert_status "GET /api/settings/meta without token → 401" "401" "$STATUS"

# ─── Webhook verification ─────────────────────────────────────────────────────
head "Meta Webhook Verification"
VERIFY_TOKEN="${META_WEBHOOK_VERIFY_TOKEN:-testtoken}"
CHALLENGE="mk_challenge_$(date +%s)"

STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
  "$BASE/webhook/meta?hub.mode=subscribe&hub.verify_token=$VERIFY_TOKEN&hub.challenge=$CHALLENGE")
assert_status "GET /webhook/meta with correct token → 200" "200" "$STATUS"

RESP=$(curl -s \
  "$BASE/webhook/meta?hub.mode=subscribe&hub.verify_token=$VERIFY_TOKEN&hub.challenge=$CHALLENGE")
[[ "$RESP" == "$CHALLENGE" ]] && ok "Webhook returns challenge string" || fail "Webhook challenge" "got: $RESP"

STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
  "$BASE/webhook/meta?hub.mode=subscribe&hub.verify_token=WRONG_TOKEN&hub.challenge=$CHALLENGE")
assert_status "GET /webhook/meta with wrong token → 403" "403" "$STATUS"

# ─── Webhook POST (simulated lead event) ──────────────────────────────────────
head "Meta Webhook POST (Simulated)"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/webhook/meta" \
  -H "Content-Type: application/json" \
  -d '{"object":"page","entry":[{"changes":[{"field":"leadgen","value":{"leadgen_id":"TEST_LEAD_ID","form_id":"TEST_FORM_ID","page_id":"TEST_PAGE_ID","ad_id":"TEST_AD_ID"}}]}]}')
assert_status "POST /webhook/meta returns 200 immediately" "200" "$STATUS"

# ─── CORS ─────────────────────────────────────────────────────────────────────
head "CORS Policy"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
  -H "Origin: https://malicious-site.com" \
  "$BASE/health")
# With CORS error the browser blocks, but curl still gets response; check header
CORS_HEADER=$(curl -s -I -H "Origin: https://malicious-site.com" "$BASE/api/campaigns" | grep -i "access-control-allow-origin" || echo "none")
[[ "$CORS_HEADER" == "none" || "$CORS_HEADER" != *"malicious-site"* ]] && ok "CORS blocks unknown origins" || fail "CORS" "malicious origin allowed"

# ─── Authenticated tests (only if TEST_TOKEN set) ─────────────────────────────
if [[ -z "$TOKEN" ]]; then
  echo -e "\n${YELLOW}⚠  Skipping authenticated tests — set TEST_TOKEN env var to run them.${NC}"
else
  head "Campaigns CRUD (Authenticated)"

  # List
  STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
    -H "Authorization: Bearer $TOKEN" "$BASE/api/campaigns")
  assert_status "GET /api/campaigns → 200" "200" "$STATUS"

  # Create
  RESP=$(curl -s -X POST "$BASE/api/campaigns" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"name":"Test Campaign CI","type":"WhatsApp","status":"Draft"}')
  CAMP_ID=$(echo "$RESP" | jq -r '.id // empty')
  [[ -n "$CAMP_ID" ]] && ok "POST /api/campaigns creates campaign (id: $CAMP_ID)" || fail "POST /api/campaigns" "$RESP"

  if [[ -n "$CAMP_ID" ]]; then
    # Update
    STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH "$BASE/api/campaigns/$CAMP_ID" \
      -H "Authorization: Bearer $TOKEN" \
      -H "Content-Type: application/json" \
      -d '{"status":"Active"}')
    assert_status "PATCH /api/campaigns/:id → 200" "200" "$STATUS"

    # Delete
    STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X DELETE "$BASE/api/campaigns/$CAMP_ID" \
      -H "Authorization: Bearer $TOKEN")
    assert_status "DELETE /api/campaigns/:id → 200" "200" "$STATUS"
  fi

  head "Meta Settings (Authenticated)"
  STATUS=$(curl -s -o /dev/null -w "%{http_code}" \
    -H "Authorization: Bearer $TOKEN" "$BASE/api/settings/meta")
  assert_status "GET /api/settings/meta → 200" "200" "$STATUS"
fi

# ─── Summary ──────────────────────────────────────────────────────────────────
TOTAL=$((PASS + FAIL))
echo ""
echo "──────────────────────────────────────────"
echo -e "Results: ${GREEN}${PASS} passed${NC} / ${RED}${FAIL} failed${NC} / ${TOTAL} total"
echo "──────────────────────────────────────────"
[[ $FAIL -eq 0 ]] && exit 0 || exit 1
