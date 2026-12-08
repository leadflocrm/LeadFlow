#!/usr/bin/env bash
# ─── LeadFlow Pre-Launch Checklist ───────────────────────────────────────────
# Run from repo root: bash scripts/pre-launch.sh
# Exits 1 if any critical check fails.
# ──────────────────────────────────────────────────────────────────────────────

PASS=0; FAIL=0; WARN=0
GREEN='\033[0;32m'; RED='\033[0;31m'; YELLOW='\033[1;33m'; NC='\033[0m'

ok()   { echo -e "${GREEN}  ✔${NC}  $1"; ((PASS++)); }
fail() { echo -e "${RED}  ✘${NC}  $1 — $2"; ((FAIL++)); }
warn() { echo -e "${YELLOW}  ⚠${NC}  $1"; ((WARN++)); }
head() { echo -e "\n${YELLOW}▶ $1${NC}"; }

# ─── 1. Secrets — no placeholder values in backend/.env ────────────────────
head "Secrets Check (backend/.env)"
ENV_FILE="backend/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  fail "backend/.env exists" "file not found"
else
  ok "backend/.env exists"
  for placeholder in "CHANGE_ME" "YOUR_META" "REPLACE_WITH"; do
    if grep -q "$placeholder" "$ENV_FILE"; then
      fail "No placeholder '$placeholder' in backend/.env" "still present — replace before launch"
    else
      ok "No '$placeholder' placeholder in backend/.env"
    fi
  done

  # Check SESSION_SECRET length (base64-32 = 44 chars)
  SECRET=$(grep '^SESSION_SECRET=' "$ENV_FILE" | cut -d= -f2)
  [[ ${#SECRET} -ge 32 ]] && ok "SESSION_SECRET is adequately long" || fail "SESSION_SECRET" "too short (${#SECRET} chars, need ≥32)"

  # Check META_WEBHOOK_VERIFY_TOKEN length
  VT=$(grep '^META_WEBHOOK_VERIFY_TOKEN=' "$ENV_FILE" | cut -d= -f2)
  [[ ${#VT} -ge 16 ]] && ok "META_WEBHOOK_VERIFY_TOKEN is adequately long" || fail "META_WEBHOOK_VERIFY_TOKEN" "too short (${#VT} chars, need ≥16)"

  # NODE_ENV must be production
  NODE_ENV_VAL=$(grep '^NODE_ENV=' "$ENV_FILE" | cut -d= -f2)
  [[ "$NODE_ENV_VAL" == "production" ]] && ok "NODE_ENV=production" || warn "NODE_ENV is '$NODE_ENV_VAL' (should be 'production' in prod .env)"

  # CORS_ORIGIN must not be localhost
  CORS_VAL=$(grep '^CORS_ORIGIN=' "$ENV_FILE" | cut -d= -f2)
  [[ "$CORS_VAL" != *"localhost"* ]] && ok "CORS_ORIGIN is not localhost" || warn "CORS_ORIGIN still points to localhost: $CORS_VAL"
fi

# ─── 2. .env files must NOT be committed ───────────────────────────────────
head ".env Git Safety"
if git -C . rev-parse --is-inside-work-tree &>/dev/null; then
  if git ls-files --error-unmatch backend/.env &>/dev/null 2>&1; then
    fail "backend/.env is NOT tracked by git" "it IS tracked — remove with: git rm --cached backend/.env"
  else
    ok "backend/.env is not tracked by git"
  fi
  if git ls-files --error-unmatch frontend/.env &>/dev/null 2>&1; then
    fail "frontend/.env is NOT tracked by git" "it IS tracked — remove with: git rm --cached frontend/.env"
  else
    ok "frontend/.env is not tracked by git"
  fi
else
  warn "Not a git repository — skipping git safety check"
fi

# ─── 3. Frontend env ────────────────────────────────────────────────────────
head "Frontend .env"
FENV="frontend/.env"
if [[ ! -f "$FENV" ]]; then
  fail "frontend/.env exists" "file not found"
else
  ok "frontend/.env exists"
  FAPI=$(grep '^VITE_API_URL=' "$FENV" | cut -d= -f2)
  [[ "$FAPI" != *"localhost"* ]] && ok "VITE_API_URL is not localhost" || warn "VITE_API_URL still points to localhost: $FAPI"
fi

# ─── 4. Deployment config files exist ───────────────────────────────────────
head "Deployment Config Files"
for f in "backend/Procfile" "render.yaml" "railway.toml" "frontend/vercel.json" "frontend/netlify.toml"; do
  [[ -f "$f" ]] && ok "$f exists" || warn "$f missing — create if needed for your platform"
done

# ─── 4b. Required settings are filled in ────────────────────────────────────
head "Required settings"
# Read KEY's value from an env file (strips Windows CR). head() is redefined above, so use sed.
val() { sed -n "s/^$2=//p" "$1" 2>/dev/null | sed -n 1p | tr -d '\r'; }
for k in SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY ENCRYPTION_KEY PLATFORM_ADMIN_KEY TRACKING_SECRET META_APP_ID META_APP_SECRET GEMINI_API_KEY PUBLIC_API_URL VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY; do
  [[ -n "$(val backend/.env $k)" ]] && ok "backend $k is set" || fail "backend $k" "empty — set it in backend/.env and on your host"
done
[[ "$(val backend/.env ENCRYPTION_KEY)" =~ ^[0-9a-fA-F]{64}$ ]] && ok "ENCRYPTION_KEY is 32 bytes (hex)" || fail "ENCRYPTION_KEY" "must be 64 hex characters"
[[ -n "$(val backend/.env DEFAULT_COUNTRY_CODE)" ]] && ok "DEFAULT_COUNTRY_CODE is set" || warn "DEFAULT_COUNTRY_CODE is empty — local phone numbers won't get a country code"
[[ "$(val backend/.env VAPID_SUBJECT)" != *example.com* ]] && ok "VAPID_SUBJECT uses your own address" || warn "VAPID_SUBJECT still uses example.com"
for k in VITE_SUPPORT_EMAIL VITE_LEGAL_ENTITY; do
  [[ -n "$(val frontend/.env $k)" ]] && ok "frontend $k is set" || fail "frontend $k" "empty — shown on the landing, Terms and Privacy pages"
done

# ─── 5. Health endpoint reachable ───────────────────────────────────────────
head "Health Check (local dev server)"
HEALTH_URL="${BASE_URL:-http://localhost:5050}/health/ready"
if command -v curl &>/dev/null; then
  STATUS=$(curl -s -o /dev/null -w "%{http_code}" --max-time 8 "$HEALTH_URL" 2>/dev/null)
  [[ "$STATUS" == "200" ]] && ok "GET $HEALTH_URL → 200 (server and database up)" || fail "GET $HEALTH_URL" "status $STATUS — start the server; 503 means the database is unreachable"
else
  warn "curl not found — skipping health check"
fi

# ─── 6. Supabase RLS reminder ───────────────────────────────────────────────
head "Supabase RLS (manual verification required)"
warn "Verify RLS is ENABLED on all tables in Supabase Dashboard → Table Editor"
warn "Run campaigns_migration.sql in Supabase SQL Editor if not done yet"
warn "Confirm meta_forms table exists for webhook account routing"

# ─── 7. Meta App configuration ──────────────────────────────────────────────
head "Meta App (manual verification required)"
warn "Meta App → Webhooks: set URL to https://your-backend.com/webhook/meta"
warn "Meta App → Webhooks: subscribe to 'leadgen' field on page object"
warn "Meta App → App Mode: must be LIVE (not development) for real leads"
warn "META_REDIRECT_URI in .env must match exactly what is set in Meta App OAuth settings"

# ─── Summary ────────────────────────────────────────────────────────────────
echo ""
echo "══════════════════════════════════════════"
echo -e "  ${GREEN}${PASS} passed${NC}  ${RED}${FAIL} failed${NC}  ${YELLOW}${WARN} warnings${NC}"
echo "══════════════════════════════════════════"
if [[ $FAIL -gt 0 ]]; then
  echo -e "${RED}❌  Fix the failures above before going live.${NC}"
  exit 1
elif [[ $WARN -gt 0 ]]; then
  echo -e "${YELLOW}⚠   Review warnings above, then you're good to launch!${NC}"
  exit 0
else
  echo -e "${GREEN}✅  All checks passed. Ready to launch!${NC}"
  exit 0
fi
