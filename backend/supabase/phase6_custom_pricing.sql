-- ==============================================================================
-- PHASE 6: Customizable subscriptions (per-seat pricing + feature add-ons)
-- Run after phase5. Idempotent.
-- ==============================================================================

-- Feature add-ons a license includes. Existing licenses keep everything.
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS features TEXT[]
  NOT NULL DEFAULT ARRAY['whatsapp','meta','ai','workflows'];
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS billing_cycle TEXT NOT NULL DEFAULT 'monthly'
  CHECK (billing_cycle IN ('monthly','annual'));

-- Single-row price list, editable from the platform console.
CREATE TABLE IF NOT EXISTS pricing_config (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  config JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE pricing_config ENABLE ROW LEVEL SECURITY;  -- service role only

INSERT INTO pricing_config (id, config) VALUES (1, '{
  "currency": "USD",
  "manager_price": 15,
  "employee_price": 9,
  "min_employees": 1,
  "max_employees": 200,
  "annual_discount_percent": 20,
  "volume_discounts": [
    { "from": 1,  "percent": 0  },
    { "from": 6,  "percent": 10 },
    { "from": 21, "percent": 20 }
  ],
  "features": {
    "whatsapp":  { "label": "WhatsApp messaging & broadcasts", "price": 20 },
    "meta":      { "label": "Meta (Facebook/Instagram) lead forms", "price": 15 },
    "ai":        { "label": "AI assistant & lead scoring", "price": 25 },
    "workflows": { "label": "Workflow automation", "price": 10 }
  }
}'::jsonb) ON CONFLICT (id) DO NOTHING;

-- A company asks for a different configuration; the platform owner approves it.
CREATE TABLE IF NOT EXISTS license_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  license_id UUID NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
  requested_employees INT NOT NULL CHECK (requested_employees >= 0),
  requested_features TEXT[] NOT NULL DEFAULT '{}',
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly','annual')),
  quote JSONB NOT NULL,                      -- full price breakdown at request time
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  note TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_pending_request_per_account
  ON license_requests (account_id) WHERE status = 'pending';
ALTER TABLE license_requests ENABLE ROW LEVEL SECURITY;
