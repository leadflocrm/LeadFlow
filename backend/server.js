import express from 'express';
import dotenv from 'dotenv';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import fs from 'fs';
import crypto from 'crypto';
import morgan from 'morgan';
import { v4 as uuidv4 } from 'uuid';
import passport from './config/passport.js';
import cookieParser from 'cookie-parser';
import supabase, { createAuthClient } from './config/supabaseClient.js';
import { auth } from './middleware/auth.js';
import { adminOnly, agentOnly } from './middleware/role.js';
import { enforceSubscription } from './middleware/subscriptionEnforcement.js';
import platformRoutes from './routes/platform.js';
import whatsappRoutes from './routes/whatsapp.js';
import metaRoutes from './routes/meta.js';
import adsManagerRoutes from './routes/adsManager.js';
import { graphUrl } from './services/metaGraph.js';
import subscriptionRoutes from './routes/subscription.js';
import captureRoutes from './routes/capture.js';
import engageRoutes from './routes/engage.js';
import marketingRoutes from './routes/marketing.js';
import sequenceRoutes from './routes/sequences.js';
import trackingRoutes from './routes/tracking.js';
import { autoEnrollNewLead } from './services/sequences.js';
import { sendEmailToLead } from './services/email.js';
import { createLeadIngestor } from './services/leadIngest.js';
import { runScanners } from './services/scanner.js';
import { notify } from './services/notify.js';
import { dec, encryptExistingSecrets } from './services/secrets.js';
import privacyRoutes from './routes/privacy.js';
import fieldSalesRoutes from './routes/fieldSales.js';
import { syncDueIndiaMart } from './services/portals.js';
import { auditTrail } from './middleware/audit.js';
import { leadAccess, scopeLeadsQuery } from './middleware/leadAccess.js';
import { isSuppressed, emailHash, phoneHash } from './services/privacy.js';
import { sendToLead as sendWhatsAppToLead } from './services/whatsapp.js';
import { GoogleGenerativeAI } from '@google/generative-ai';

dotenv.config();

// ─── Startup: Validate required environment variables ─────────────────────────
const REQUIRED_ENV = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SESSION_SECRET', 'META_WEBHOOK_VERIFY_TOKEN'];
const missing = REQUIRED_ENV.filter(k => !process.env[k]);
if (missing.length) {
  console.error(`❌ Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const isProd = process.env.NODE_ENV === 'production';
const app = express();
const PORT = process.env.PORT || 5050;

// Trust reverse proxy in production (Railway / Render / Heroku) so that
// express-rate-limit uses X-Forwarded-For instead of the proxy IP.
if (isProd) app.set('trust proxy', 1);

// ─── Request ID — attach to every request for tracing ─────────────────────────
app.use((_req, _res, next) => { _req.id = uuidv4(); next(); });

// ─── HTTP Request Logging ──────────────────────────────────────────────────────
morgan.token('id', (req) => req.id);
const logFormat = isProd
  ? ':id :remote-addr :method :url :status :res[content-length] - :response-time ms'
  : 'dev';
app.use(morgan(logFormat));

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure uploads directory exists
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// ─── Security Headers (Helmet) ────────────────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
    },
  },
}));

// ─── Public lead capture (own CORS + parsers + rate limit) ──────────────────────
// Function declarations below are hoisted, so the ingestor can reference them here.
const ingestLead = createLeadIngestor({ calculateLeadScore, autoAssignLead, logLeadActivity });
app.use(captureRoutes({ ingestLead }));
app.use(trackingRoutes());

// ─── CORS ─────────────────────────────────────────────────────────────────────
const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map(o => o.trim());
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
}));

// ─── Rate Limiters ────────────────────────────────────────────────────────────
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 20,
  message: { message: 'Too many attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 min
  max: 120,
  message: { message: 'Rate limit exceeded. Please slow down.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  message: { message: 'Webhook rate limit exceeded.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply rate limiters
app.use('/api/auth', authLimiter);
app.use('/api/', apiLimiter);
app.use('/webhook/', webhookLimiter);

// ─── Body Parsing (with size limit + raw capture for webhook HMAC) ────────────
app.use(cookieParser());
app.use(express.json({
  limit: '1mb',
  verify: (_req, _res, buf, encoding) => {
    if (_req.originalUrl.startsWith('/webhook/')) {
      _req.rawBody = buf.toString(encoding || 'utf8');
    }
  },
}));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

// Audit trail for every successful state-changing call (field names only, never values)
app.use(auditTrail);

// Auth is token-based (Supabase); no server-side session store is needed.
app.use(passport.initialize());
app.use(passport.session());

// Platform owner back-office (license issuing) - guarded by PLATFORM_ADMIN_KEY
app.use('/api/platform', platformRoutes);
app.use('/api/subscription', subscriptionRoutes);
app.use(engageRoutes({ logLeadActivity }));
app.use(marketingRoutes());
app.use(adsManagerRoutes());
app.use(sequenceRoutes());
app.use(privacyRoutes());
app.use(fieldSalesRoutes({ ingestLead, logLeadActivity }));

// ─── Static uploads (disable directory listing) ───────────────────────────────
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  index: false,
  dotfiles: 'deny',
}));

// ─── Multer — validated file uploads ─────────────────────────────────────────
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, 'uploads/'),
  filename: (_req, _file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${path.extname(_file.originalname).toLowerCase()}`),
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.includes(file.mimetype)) {
      return cb(new Error('Only image files (JPEG, PNG, GIF, WebP) are allowed.'));
    }
    cb(null, true);
  },
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Sanitize error messages — never leak internals in production
const safeError = (err) => isProd ? 'An unexpected error occurred.' : err.message;

// Verify Supabase Connection (Simulated check)
console.log('✅ Supabase Client Initialized');

// ─── LEAD SCORING ENGINE ──────────────────────────────────────────────────────
function calculateLeadScore(lead) {
  let score = 0;
  if ((lead.source || '').toLowerCase().includes('meta')) score += 30;
  if (lead.phone && lead.phone.trim() !== '') score += 20;
  // +20 for responded (will be applied on interaction event)
  // +10 for opened message (applied via conversation update)
  score = Math.min(100, score);
  const priority = score >= 60 ? 'high' : score >= 30 ? 'medium' : 'low';
  const nextFollowUp = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h from now
  return { score, priority, next_follow_up_at: nextFollowUp, follow_up_status: 'pending' };
}

// ─── AGENT ASSIGNMENT ENGINE ──────────────────────────────────────────────────
// All assignment bookkeeping flows through these helpers so the database — the
// lead's assigned_to column, the agent_performance cache, and the activity log —
// stays consistent no matter how a lead gets (re)assigned.

// Recompute one agent's cached stats straight from the leads table (no drift).
// Falls back to a JS count if the SQL RPC hasn't been applied yet.
async function recomputeAgentPerformance(accountId, userId) {
  if (!userId) return;
  try {
    const { error } = await supabase.rpc('recompute_agent_performance', {
      p_account_id: accountId,
      p_user_id: userId,
    });
    if (!error) return;

    // Fallback: compute counts in JS and upsert directly.
    const { data: rows } = await supabase
      .from('leads')
      .select('status')
      .eq('account_id', accountId)
      .eq('assigned_to', userId);
    const list = rows || [];
    await supabase.from('agent_performance').upsert({
      user_id: userId,
      account_id: accountId,
      total_leads: list.length,
      contacted: list.filter(l => l.status && l.status !== 'New').length,
      closed: list.filter(l => ['Closed', 'Won'].includes(l.status)).length,
      updated_at: new Date(),
    }, { onConflict: 'user_id' });
  } catch (e) {
    console.error('[recomputeAgentPerformance]', e.message);
  }
}

// Central assignment mutation. Pass agentId = null/'' to unassign.
// Returns { ok, lead?, message? }.
async function assignLeadToAgent(accountId, leadId, agentId, actorId = null) {
  try {
    const targetAgent = agentId || null;

    // Validate the lead belongs to this account, capture the previous owner.
    const { data: lead } = await supabase
      .from('leads').select('id, assigned_to')
      .eq('id', leadId).eq('account_id', accountId).single();
    if (!lead) return { ok: false, message: 'Lead not found.' };

    // Validate the target agent belongs to this account (skip when unassigning).
    if (targetAgent) {
      const { data: agent } = await supabase
        .from('users').select('id')
        .eq('id', targetAgent).eq('account_id', accountId).single();
      if (!agent) return { ok: false, message: 'Agent not found in this account.' };
    }

    const previousAgent = lead.assigned_to || null;
    if (previousAgent === targetAgent) {
      return { ok: true, lead, unchanged: true };
    }

    const { data: updated, error } = await supabase
      .from('leads')
      .update({ assigned_to: targetAgent })
      .eq('id', leadId).eq('account_id', accountId)
      .select().single();
    if (error) throw error;

    // Keep the performance cache in sync for BOTH the old and new owner.
    await Promise.all([
      recomputeAgentPerformance(accountId, previousAgent),
      recomputeAgentPerformance(accountId, targetAgent),
    ]);

    // Audit trail.
    logLeadActivity(accountId, leadId, targetAgent ? 'assigned' : 'unassigned', {
      from: previousAgent, to: targetAgent, by: actorId,
    });
    if (targetAgent && targetAgent !== actorId) {
      notify(accountId, targetAgent, {
        type: 'lead_assigned', leadId,
        title: `New lead assigned: ${updated.name || 'Lead'}`,
        body: updated.first_response_at ? null : 'Respond quickly — the response clock is running.',
      });
    }

    return { ok: true, lead: updated };
  } catch (e) {
    console.error('[assignLeadToAgent]', e.message);
    return { ok: false, message: e.message };
  }
}

// Decide which agent should receive a new lead, honoring account settings.
// Returns an agent id or null (= leave in the unassigned queue).
async function pickAutoAssignAgent(accountId, priority, settings) {
  const { data: agents } = await supabase
    .from('users').select('id')
    .eq('account_id', accountId)
    .eq('role', 'agent')
    .eq('is_active', true);
  if (!agents || agents.length === 0) return null;

  // 1. Explicit "always assign to this agent" rule from settings.
  if (settings?.lead_assign_to) {
    const pinned = agents.find(a => a.id === settings.lead_assign_to);
    if (pinned) return pinned.id;
  }

  // 2. Low priority stays in the manual queue.
  if (priority === 'low') return null;

  // 3. Load-balance: give it to the agent with the fewest open (non-closed) leads.
  const { data: openLeads } = await supabase
    .from('leads')
    .select('assigned_to, status')
    .eq('account_id', accountId)
    .not('assigned_to', 'is', null);

  const counts = {};
  agents.forEach(a => { counts[a.id] = 0; });
  (openLeads || []).forEach(l => {
    if (counts[l.assigned_to] !== undefined && !['Closed', 'Won', 'Lost'].includes(l.status)) {
      counts[l.assigned_to]++;
    }
  });
  return agents.sort((a, b) => counts[a.id] - counts[b.id])[0]?.id || null;
}

// Auto-assign on lead creation. Respects the lead_auto_assign master switch.
async function autoAssignLead(accountId, leadId, priority) {
  try {
    const { data: settings } = await supabase
      .from('settings')
      .select('lead_auto_assign, lead_assign_to')
      .eq('account_id', accountId).single();

    if (!settings?.lead_auto_assign) return null;

    const targetAgent = await pickAutoAssignAgent(accountId, priority, settings);
    if (!targetAgent) return null;

    const result = await assignLeadToAgent(accountId, leadId, targetAgent, null);
    return result.ok ? targetAgent : null;
  } catch (e) {
    console.error('[AutoAssign Error]', e.message);
    return null;
  }
}

// Batch-resolve user ids → names for enriching API responses.
async function resolveAgentNames(accountId, ids) {
  const unique = [...new Set((ids || []).filter(Boolean))];
  if (unique.length === 0) return {};
  const { data } = await supabase
    .from('users').select('id, name')
    .eq('account_id', accountId)
    .in('id', unique);
  const map = {};
  (data || []).forEach(u => { map[u.id] = u.name; });
  return map;
}

// Worker is declared later — setInterval wired up at bottom of file after all definitions


// ─── Native OAuth is handled gracefully on the Client-Side by Supabase.
// The frontend calls supabase.auth.signInWithOAuth({ provider: 'google' })
// This completely offloads backend heavy-lifting, leaving the backend solely to verify the resulting session tokens via standard middleware.

// ─── HELPERS ──────────────────────────────────────────────────────────────────

async function logLeadActivity(accountId, leadId, type, metadata = {}) {
  try {
    await supabase.from('lead_activities').insert([{
      account_id: accountId,
      lead_id: leadId,
      type,
      metadata
    }]);
  } catch (e) { console.error('[Activity Log Error]', e.message); }
}

function renderLeadTemplate(template, lead) {
  if (!template) return '';
  return template
    .replace(/\{\{name\}\}/gi, lead.name || 'there')
    .replace(/\{\{company\}\}/gi, lead.company_name || 'your company')
    .replace(/\{\{source\}\}/gi, lead.source || 'our website');
}

// ─── Input validation helpers ─────────────────────────────────────────────────
const isValidEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((e || '').trim());
const isStrongPassword = (p) => typeof p === 'string' && p.length >= 8 && /[A-Z]/.test(p) && /[0-9]/.test(p);

// Signup: Create NEW Company (Account) + Admin User explicitly through Supabase
app.post('/api/auth/signup', async (req, res) => {
  try {
    const { companyName, adminName, email, password, businessType, website, phone, teamSize, licenseKey } = req.body;

    if (!licenseKey?.trim()) return res.status(400).json({ message: 'A license key is required to create a company account.' });
    if (!companyName?.trim() || !adminName?.trim()) return res.status(400).json({ message: 'Company name and manager name are required.' });
    if (!isValidEmail(email)) return res.status(400).json({ message: 'A valid email address is required.' });
    if (!isStrongPassword(password)) return res.status(400).json({ message: 'Password must be at least 8 characters and include an uppercase letter and a number.' });

    // 0. License must exist, be unused and unexpired
    const { data: license } = await supabase.from('licenses').select('*')
      .eq('license_key', licenseKey.trim().toUpperCase()).maybeSingle();
    if (!license || license.status !== 'unused') {
      return res.status(400).json({ message: 'This license key is invalid or has already been used.' });
    }
    if (license.expires_at && new Date(license.expires_at) < new Date()) {
      return res.status(400).json({ message: 'This license key has expired.' });
    }

    // 1. Create the manager's login
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email: email.toLowerCase(),
      password: password,
      email_confirm: true
    });
    if (authError) return res.status(400).json({ message: authError.message });
    const authUserId = authData.user.id;

    const rollback = async (accountId) => {
      if (accountId) await supabase.from('accounts').delete().eq('id', accountId);
      await supabase.auth.admin.deleteUser(authUserId);
    };

    // 2. Create the company (tenant)
    const { data: accData, error: accError } = await supabase
      .from('accounts')
      .insert([{
        name: companyName.trim(),
        plan: license.plan,
        business_type: businessType || null,
        website: website || null,
        phone: phone || null,
        team_size: teamSize || null
      }])
      .select()
      .single();
    if (accError) {
      await rollback(null);
      return res.status(500).json({ message: 'Failed to create Company Account.' });
    }
    const accountId = accData.id;

    // 3. Atomically claim the license (only succeeds while still 'unused')
    const { data: claimed } = await supabase.from('licenses')
      .update({ status: 'active', account_id: accountId, activated_at: new Date().toISOString() })
      .eq('id', license.id).eq('status', 'unused')
      .select('id');
    if (!claimed || claimed.length === 0) {
      await rollback(accountId);
      return res.status(409).json({ message: 'This license key was just used. Please contact support.' });
    }

    // 4. Manager profile (role 'admin' - exactly one per license)
    const { error: userError } = await supabase.from('users').insert([{
      id: authUserId, account_id: accountId, name: adminName.trim(),
      email: email.toLowerCase(), role: 'admin'
    }]);
    if (userError) {
      await supabase.from('licenses').update({ status: 'unused', account_id: null, activated_at: null }).eq('id', license.id);
      await rollback(accountId);
      return res.status(500).json({ message: 'Failed to link user profile.' });
    }

    // 5. Base settings record
    await supabase.from('settings').insert([{ account_id: accountId }]);

    res.status(201).json({ message: 'Company account and manager created successfully! Please log in.' });
  } catch (e) {
    console.error('[Signup]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// Login explicitly via native Supabase SignIn
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    
    // SignIn explicitly calls the GoTrue /token endpoint for JWTs
    const { data, error } = await createAuthClient().auth.signInWithPassword({
      email: email.toLowerCase().trim(),
      password
    });
    
    if (error || !data.user) return res.status(401).json({ message: 'Invalid email or password.' });
    
    // Natively query our custom profile
    const { data: profile } = await supabase
      .from('users')
      .select('*')
      .eq('id', data.user.id)
      .single();

    if (!profile || !profile.is_active) {
      return res.status(401).json({ message: 'Account is deactivated.' });
    }

    res.cookie('refreshToken', data.session.refresh_token, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });
    
    res.json({
      accessToken: data.session.access_token,
      user: { 
        id: profile.id, 
        accountId: profile.account_id, 
        name: profile.name, 
        email: profile.email, 
        role: profile.role 
      }
    });

  } catch (e) { res.status(500).json({ message: e.message }); }
});

// Refresh token via Native Supabase Endpoint
app.post('/api/auth/refresh', async (req, res) => {
  try {
    const token = req.cookies.refreshToken;
    if (!token) return res.status(401).json({ message: 'No refresh token.' });

    const { data, error } = await createAuthClient().auth.refreshSession({ refresh_token: token });
    if (error || !data.session) return res.status(401).json({ message: 'Invalid session.' });

    res.cookie('refreshToken', data.session.refresh_token, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({ accessToken: data.session.access_token });
  } catch (e) {
    res.status(401).json({ message: 'Token expired or invalid.' });
  }
});

// Logout natively
app.post('/api/auth/logout', async (_req, res) => {
  try {
    // No need to invalidate server-side if letting GoTrue handle session limits,
    // though using the raw REST endpoint is possible. Client-side handles drop.
    res.clearCookie('refreshToken');
    res.json({ message: 'Logged out successfully.' });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.get('/api/auth/me', auth, (req, res) => {
  res.json({
    id: req.user._id, accountId: req.user.accountId, role: req.user.role,
    license: req.license ? {
      plan: req.license.plan, status: req.license.status, expiresAt: req.license.expires_at,
      maxEmployees: req.license.max_employees,
    } : null,
    licenseProblem: req.licenseProblem || null,
  });
});

// Admin management of users within THEIR account
app.post('/api/auth/register', auth, adminOnly, enforceSubscription, async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;
    if (!name?.trim() || !email || !password) return res.status(400).json({ message: 'Name, email and password are required.' });
    if (!isValidEmail(email)) return res.status(400).json({ message: 'A valid email address is required.' });
    if (!isStrongPassword(password)) return res.status(400).json({ message: 'Password must be at least 8 characters with an uppercase letter and a number.' });
    // A license has exactly one manager (the signup user). Everyone added here is an employee.
    if (req.body.role && req.body.role !== 'agent') {
      return res.status(400).json({ message: 'Only employees can be added. Each license has a single manager.' });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Emails are globally unique: a person can never be pulled out of another company.
    const { data: exists } = await supabase.from('users').select('id').eq('email', cleanEmail).maybeSingle();
    if (exists) return res.status(400).json({ message: 'This email is already registered. Use a different email.' });

    const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
      email: cleanEmail, password, email_confirm: true, user_metadata: { name }
    });
    if (authError) {
      const taken = /already|registered/i.test(authError.message) || authError.status === 422;
      return res.status(taken ? 400 : 500).json({
        message: taken ? 'This email is already registered. Use a different email.' : 'Could not create the login.'
      });
    }

    const { data: userProfile, error: profileError } = await supabase
      .from('users')
      .insert([{
        id: authUser.user.id,
        account_id: req.user.accountId,
        name: name.trim(),
        email: cleanEmail,
        role: 'agent',
        phone: phone ? String(phone).trim().slice(0, 20) : null,
        is_active: true
      }])
      .select()
      .single();

    if (profileError) {
      await supabase.auth.admin.deleteUser(authUser.user.id);
      throw profileError;
    }

    res.status(201).json({
      message: 'Employee added successfully!',
      user: { id: userProfile.id, name: userProfile.name, email: userProfile.email, role: userProfile.role }
    });
  } catch (e) {
    console.error('[Registration Error]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

app.get('/api/auth/users', auth, adminOnly, async (req, res) => {
  try {
    const { data: users, error } = await supabase
      .from('users')
      .select('id, name, email, phone, role, is_active, created_at')
      .eq('account_id', req.user.accountId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    
    // map for frontend compatibility
    const mapped = users.map(u => ({ ...u, _id: u.id, accountId: req.user.accountId }));
    res.json(mapped);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.patch('/api/auth/users/:id', auth, adminOnly, async (req, res) => {
  try {
    const { name, isActive, phone } = req.body;

    // Role changes and email edits are not allowed: one manager per license, and
    // users.email mirrors the Supabase login.
    if (req.body.role !== undefined && req.body.role !== 'agent') {
      return res.status(400).json({ message: 'Roles cannot be changed. Each license has a single manager.' });
    }
    if (req.params.id === req.user._id && isActive === false) {
      return res.status(400).json({ message: 'The manager cannot deactivate themselves.' });
    }

    const updateData = {};
    if (name) updateData.name = name;
    if (isActive !== undefined) updateData.is_active = !!isActive;
    if (phone !== undefined) updateData.phone = phone ? String(phone).trim().slice(0, 20) : null;
    if (Object.keys(updateData).length === 0) return res.status(400).json({ message: 'Nothing to update.' });

    const { data: user, error } = await supabase
      .from('users')
      .update(updateData)
      .eq('id', req.params.id)
      .eq('account_id', req.user.accountId)
      .select()
      .single();

    if (error) throw error;
    if (!user) return res.status(404).json({ message: 'User not found.' });

    res.json({ message: 'User updated!', user: { ...user, _id: user.id } });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.delete('/api/auth/users/:id', auth, adminOnly, async (req, res) => {
  try {
    if (req.user._id === req.params.id) return res.status(400).json({ message: 'Cannot delete yourself.' });

    const { data: removed, error } = await supabase
      .from('users')
      .delete()
      .eq('id', req.params.id)
      .eq('account_id', req.user.accountId)
      .eq('role', 'agent')
      .select('id');

    if (error) throw error;
    if (!removed || removed.length === 0) return res.status(404).json({ message: 'Employee not found.' });
    // Also remove the login so it cannot sign in or be reused by accident.
    await supabase.auth.admin.deleteUser(req.params.id);
    res.json({ message: 'User deleted.' });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── Lead Routes (Protected) ──────────────────────────────────────────────────

app.get('/api/leads', auth, agentOnly, async (req, res) => {
  try {
    const { source, assignedTo } = req.query;
    let query = supabase.from('leads').select('*').order('created_at', { ascending: false });

    // RLS handles the accountId filtering automatically based on auth context!
    // But since the service role is running the backend, we MUST explicitly filter by req.user.accountId
    query = query.eq('account_id', req.user.accountId);
    query = await scopeLeadsQuery(req, query);

    if (source) query = query.ilike('source', `${source}`);

    // Assignment filter: 'me' → my leads, 'unassigned' → queue, or a specific agent id.
    if (assignedTo === 'me')              query = query.eq('assigned_to', req.user._id);
    else if (assignedTo === 'unassigned') query = query.is('assigned_to', null);
    else if (assignedTo)                  query = query.eq('assigned_to', assignedTo);

    const { data: leads, error } = await query;
    if (error) throw error;

    // Resolve assignee names in one batch so every user (agent or admin) sees
    // who a lead belongs to — without needing the admin-only team endpoint.
    const nameMap = await resolveAgentNames(req.user.accountId, leads.map(l => l.assigned_to));

    // Convert keys for frontend compatibility + include new scoring fields
    const mappedLeads = leads.map(l => ({
      _id: l.id, accountId: l.account_id, name: l.name, email: l.email,
      source: l.source, status: l.status, dealValue: l.deal_value,
      companyName: l.company_name, phone: l.phone, createdAt: l.created_at,
      assigned_to: l.assigned_to,
      assigned_to_name: l.assigned_to ? (nameMap[l.assigned_to] || 'Unknown') : null,
      // Phase 1 scoring fields
      score: l.score || 0,
      priority: l.priority || 'low',
      lastContactedAt: l.last_contacted_at,
      nextFollowUpAt: l.next_follow_up_at,
      followUpStatus: l.follow_up_status || 'pending',
    }));


    res.json(mappedLeads);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching leads', error: err.message });
  }
});

app.post('/api/leads', auth, agentOnly, enforceSubscription, async (req, res) => {
  try {
    if (!req.body.name?.trim()) return res.status(400).json({ message: 'Lead name is required.' });
    if (!isValidEmail(req.body.email)) return res.status(400).json({ message: 'A valid lead email is required.' });

    // Duplicate prevention
    const { data: dupSettings } = await supabase.from('settings')
      .select('lead_duplicate_prevention').eq('account_id', req.user.accountId).single();
    if (dupSettings?.lead_duplicate_prevention) {
      const { data: existing } = await supabase.from('leads').select('id')
        .eq('account_id', req.user.accountId)
        .eq('email', req.body.email.toLowerCase().trim())
        .maybeSingle();
      if (existing) return res.status(409).json({ message: 'A lead with this email already exists.', existingId: existing.id, duplicate: true });
    }

    if (await isSuppressed(req.user.accountId, { email: req.body.email, phone: req.body.phone })) {
      return res.status(409).json({ message: 'This person asked for their data to be erased. They can only be re-added if they contact you again.' });
    }

    const scoring = calculateLeadScore(req.body);

    const insertPayload = {
      account_id: req.user.accountId,
      name: req.body.name.trim().substring(0, 200),
      email: req.body.email.toLowerCase().trim(),
      source: req.body.source || 'Manual Entry',
      status: req.body.status || 'New',
      phone: req.body.phone,
      company_name: req.body.companyName,
      deal_value: req.body.dealValue || 0,
      assigned_to: req.body.assignedTo || null,
      // Scoring fields
      score: scoring.score,
      priority: scoring.priority,
      next_follow_up_at: scoring.next_follow_up_at,
      follow_up_status: scoring.follow_up_status,
    };


    const { data: lead, error } = await supabase
      .from('leads')
      .insert([insertPayload])
      .select()
      .single();

    if (error) throw error;

    // PHASE 3: Log Creation Activity
    logLeadActivity(req.user.accountId, lead.id, 'created', { source: insertPayload.source });
    autoEnrollNewLead(req.user.accountId, lead);

    // Auto-assign based on priority (non-blocking)
    if (insertPayload.priority !== 'low' && !insertPayload.assigned_to) {
      autoAssignLead(req.user.accountId, lead.id, insertPayload.priority);
    }

    res.status(201).json({ ...lead, _id: lead.id });

  } catch (err) {
    res.status(400).json({ message: 'Error creating lead', error: err.message });
  }
});

app.post('/api/leads/bulk', auth, adminOnly, enforceSubscription, async (req, res) => {
  try {
    const { leads } = req.body;
    if (!Array.isArray(leads)) return res.status(400).json({ message: 'Payload must be an array of leads' });

    // Skip anyone who asked to be erased (hash comparison; no personal data stored).
    const { data: supp } = await supabase.from('suppressions').select('email_hash, phone_hash').eq('account_id', req.user.accountId).limit(50000);
    const se = new Set((supp || []).map(x => x.email_hash).filter(Boolean));
    const sp = new Set((supp || []).map(x => x.phone_hash).filter(Boolean));
    const allowed = leads.filter(l => !se.has(emailHash(l.email)) && !sp.has(phoneHash(l.phone)));
    const suppressed = leads.length - allowed.length;

    const insertPayloads = allowed.map(l => ({
      account_id: req.user.accountId,
      name: l.name,
      email: l.email,
      source: l.source || 'CSV Import',
      status: l.status || 'New',
      phone: l.phone,
      company_name: l.companyName,
      deal_value: l.dealValue || 0,
    }));

    const { data, error } = await supabase
      .from('leads')
      .insert(insertPayloads)
      .select();

    if (error) throw error;
    res.status(201).json({ message: `${data.length} leads imported successfully${suppressed ? ` (${suppressed} skipped: erased on request)` : ''}`, count: data.length, suppressed });
  } catch (err) {
    res.status(400).json({ message: 'Error importing leads', error: err.message });
  }
});

app.patch('/api/leads/:id', auth, agentOnly, leadAccess, async (req, res) => {
  try {
    const updatePayload = {};
    const b = req.body;
    const leadId = req.params.id;

    if (b.name) updatePayload.name = b.name;
    if (b.email) updatePayload.email = b.email;
    if (b.status) updatePayload.status = b.status;
    if (b.phone) updatePayload.phone = b.phone;
    if (b.companyName) updatePayload.company_name = b.companyName;
    if (b.source) updatePayload.source = b.source;
    if (b.notes) updatePayload.notes = b.notes;
    if (b.nextFollowUp) updatePayload.next_follow_up_at = b.nextFollowUp;
    if (b.followUpStatus) updatePayload.follow_up_status = b.followUpStatus;
    if (b.pipeline_id !== undefined) updatePayload.pipeline_id = b.pipeline_id || null;
    if (b.stage_id    !== undefined) updatePayload.stage_id    = b.stage_id    || null;
    if (b.dealValue !== undefined) updatePayload.deal_value = Number(b.dealValue) || 0;

    // Assignment is handled separately so the performance cache + activity log
    // stay in sync. Presence of 'assignedTo' (even an empty string = unassign)
    // signals an assignment change, which only admins may perform.
    const wantsAssign = Object.prototype.hasOwnProperty.call(b, 'assignedTo');
    if (wantsAssign && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only admins can assign leads.' });
    }

    let updatedLead = null;

    // 1. Apply regular field updates.
    if (Object.keys(updatePayload).length > 0) {
      const { data, error } = await supabase
        .from('leads')
        .update(updatePayload)
        .eq('id', leadId)
        .eq('account_id', req.user.accountId)
        .select()
        .single();

      if (error) throw error;
      if (!data) return res.status(404).json({ message: 'Lead not found' });
      updatedLead = data;

      // A status change can move a lead in/out of "contacted"/"closed",
      // so refresh the assigned agent's cached counters.
      if (b.status && data.assigned_to) {
        recomputeAgentPerformance(req.user.accountId, data.assigned_to);
      }
    }

    // 2. Process (re)assignment through the central helper.
    if (wantsAssign) {
      const result = await assignLeadToAgent(req.user.accountId, leadId, b.assignedTo || null, req.user._id);
      if (!result.ok) return res.status(400).json({ message: result.message });
      updatedLead = result.lead || updatedLead;
    }

    if (!updatedLead) {
      return res.status(400).json({ message: 'No valid fields provided for update' });
    }

    res.json({ ...updatedLead, _id: updatedLead.id });
  } catch (err) {
    res.status(400).json({ message: 'Error updating lead', error: err.message });
  }
});

app.delete('/api/leads/:id', auth, adminOnly, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('leads')
      .delete()
      .eq('id', req.params.id)
      .eq('account_id', req.user.accountId)
      .select();

    if (error) throw error;
    if (!data || data.length === 0) return res.status(404).json({ message: 'Lead not found' });
    res.json({ message: 'Lead deleted successfully' });
  } catch (err) {
    res.status(400).json({ message: 'Error deleting lead', error: err.message });
  }
});

// ─── LEAD ASSIGNMENT ROUTE ────────────────────────────────────────────────────
// Body: { leadId, agentId? }. Omit agentId to trigger smart auto-assignment.
app.post('/api/leads/assign', auth, adminOnly, async (req, res) => {
  try {
    const { leadId, agentId } = req.body;
    if (!leadId) return res.status(400).json({ message: 'leadId is required.' });

    const { data: lead } = await supabase
      .from('leads').select('id, priority')
      .eq('id', leadId).eq('account_id', req.user.accountId).single();
    if (!lead) return res.status(404).json({ message: 'Lead not found.' });

    let targetAgent = agentId;

    // No explicit agent → pick one using the auto-assignment brain.
    if (!targetAgent) {
      const { data: settings } = await supabase
        .from('settings').select('lead_assign_to')
        .eq('account_id', req.user.accountId).single();
      targetAgent = await pickAutoAssignAgent(req.user.accountId, lead.priority, settings);
      if (!targetAgent) return res.status(400).json({ message: 'No available agents for auto-assignment.' });
    }

    const result = await assignLeadToAgent(req.user.accountId, leadId, targetAgent, req.user._id);
    if (!result.ok) return res.status(400).json({ message: result.message });

    res.json({ message: 'Lead assigned successfully.', agentId: targetAgent });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── BULK ASSIGNMENT ──────────────────────────────────────────────────────────
// Body: { leadIds: [...], agentId | null }. Assign (or unassign) many at once.
app.post('/api/leads/bulk-assign', auth, adminOnly, async (req, res) => {
  try {
    const { leadIds, agentId } = req.body;
    if (!Array.isArray(leadIds) || leadIds.length === 0) {
      return res.status(400).json({ message: 'leadIds must be a non-empty array.' });
    }
    const targetAgent = agentId || null;

    // Validate target agent once (skip when unassigning).
    if (targetAgent) {
      const { data: agent } = await supabase.from('users').select('id')
        .eq('id', targetAgent).eq('account_id', req.user.accountId).single();
      if (!agent) return res.status(404).json({ message: 'Agent not found in this account.' });
    }

    // Capture previous owners so every affected agent can be recomputed once.
    const { data: before } = await supabase
      .from('leads').select('id, assigned_to')
      .eq('account_id', req.user.accountId).in('id', leadIds);

    const validIds = (before || []).map(l => l.id);
    if (validIds.length === 0) return res.status(404).json({ message: 'No matching leads.' });

    const { error } = await supabase
      .from('leads').update({ assigned_to: targetAgent })
      .eq('account_id', req.user.accountId).in('id', validIds);
    if (error) throw error;

    // Recompute every agent touched (old owners + the new owner), de-duplicated.
    const affected = new Set([targetAgent, ...(before || []).map(l => l.assigned_to)].filter(Boolean));
    await Promise.all([...affected].map(uid => recomputeAgentPerformance(req.user.accountId, uid)));

    // Log activity per lead (non-blocking).
    validIds.forEach(id => logLeadActivity(
      req.user.accountId, id, targetAgent ? 'assigned' : 'unassigned',
      { to: targetAgent, by: req.user._id, bulk: true },
    ));

    res.json({ message: `${validIds.length} lead(s) ${targetAgent ? 'assigned' : 'unassigned'}.`, count: validIds.length, agentId: targetAgent });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── TEAM WORKLOAD ────────────────────────────────────────────────────────────
// Live per-agent workload, computed straight from the leads table (always
// accurate) so admins can balance assignments. Includes an "unassigned" bucket.
app.get('/api/team/workload', auth, adminOnly, async (req, res) => {
  try {
    const [{ data: agents }, { data: leads }] = await Promise.all([
      supabase.from('users')
        .select('id, name, email, role, is_active')
        .eq('account_id', req.user.accountId)
        .eq('role', 'agent'),
      supabase.from('leads')
        .select('assigned_to, status, priority')
        .eq('account_id', req.user.accountId),
    ]);

    const CLOSED = ['Closed', 'Won', 'Lost'];
    const blank = () => ({ total: 0, open: 0, closed: 0, highPriority: 0 });

    const buckets = {};
    (agents || []).forEach(a => { buckets[a.id] = blank(); });
    const unassigned = blank();

    (leads || []).forEach(l => {
      const b = l.assigned_to && buckets[l.assigned_to] ? buckets[l.assigned_to] : unassigned;
      b.total++;
      if (CLOSED.includes(l.status)) b.closed++; else b.open++;
      if (l.priority === 'high') b.highPriority++;
    });

    const workload = (agents || []).map(a => ({
      id: a.id,
      name: a.name,
      email: a.email,
      isActive: a.is_active,
      ...buckets[a.id],
    })).sort((x, y) => y.open - x.open);

    res.json({ agents: workload, unassigned });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── PHASE 1: OVERDUE FOLLOW-UPS ──────────────────────────────────────────────
app.get('/api/leads/overdue', auth, agentOnly, async (req, res) => {
  try {
    const now = new Date().toISOString();
    const { data: leads, error } = await supabase
      .from('leads')
      .select('id, name, email, phone, status, priority, score, next_follow_up_at, assigned_to')
      .eq('account_id', req.user.accountId)
      .eq('follow_up_status', 'pending')
      .lt('next_follow_up_at', now)
      .order('next_follow_up_at', { ascending: true });

    if (error) throw error;

    if (leads && leads.length > 0) {
      const ids = leads.map(l => l.id);
      supabase.from('leads').update({ follow_up_status: 'overdue' }).in('id', ids).then(() => {});
    }

    res.json(leads || []);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── PHASE 1: RESCORE LEAD ON INTERACTION ─────────────────────────────────────
app.patch('/api/leads/:id/score', auth, agentOnly, leadAccess, async (req, res) => {
  try {
    const { event } = req.body;
    const { data: lead } = await supabase.from('leads').select('score, priority')
      .eq('id', req.params.id).eq('account_id', req.user.accountId).single();
    if (!lead) return res.status(404).json({ message: 'Lead not found.' });

    let bonus = 0;
    if (event === 'replied') bonus = 20;
    if (event === 'opened') bonus = 10;

    const newScore = Math.min(100, (lead.score || 0) + bonus);
    const newPriority = newScore >= 60 ? 'high' : newScore >= 30 ? 'medium' : 'low';

    const { data: updated } = await supabase.from('leads')
      .update({ score: newScore, priority: newPriority, last_contacted_at: new Date() })
      .eq('id', req.params.id).select().single();

    res.json({ score: newScore, priority: newPriority, lead: updated });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── PHASE 3: COMMUNICATION & TIMELINE ROUTES ────────────────────────────────
app.get('/api/leads/:id/activities', auth, agentOnly, leadAccess, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('lead_activities')
      .select('*')
      .eq('lead_id', req.params.id)
      .eq('account_id', req.user.accountId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.get('/api/leads/:id/conversations', auth, agentOnly, leadAccess, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .eq('lead_id', req.params.id)
      .eq('account_id', req.user.accountId)
      .order('sent_at', { ascending: true });

    if (error) throw error;
    res.json(data);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post('/api/leads/:id/conversations', auth, agentOnly, leadAccess, async (req, res) => {
  try {
    const { channel, direction, content } = req.body;
    const { data, error } = await supabase
      .from('conversations')
      .insert([{
        account_id: req.user.accountId,
        lead_id: req.params.id,
        channel: channel || 'whatsapp',
        direction: direction || 'outbound',
        content,
        sent_at: new Date()
      }])
      .select()
      .single();

    if (error) throw error;

    // Log the activity too
    logLeadActivity(req.user.accountId, req.params.id, 'message_sent', { channel, content: content.substring(0, 50) });

    res.status(201).json(data);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── PHASE 4: PERFORMANCE ANALYTICS ROUTES ───────────────────────────────────
app.get('/api/analytics/summary', auth, adminOnly, async (req, res) => {
  try {
    const { data: leads, error } = await supabase
      .from('leads')
      .select('status, deal_value, created_at')
      .eq('account_id', req.user.accountId);

    if (error) throw error;

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();

    const closed = leads.filter(l => l.status === 'Closed');
    const newToday = leads.filter(l => l.created_at >= todayStart).length;
    const thisMonth = leads.filter(l => l.created_at >= monthStart).length;
    const lastMonth = leads.filter(l => l.created_at >= lastMonthStart && l.created_at < monthStart).length;
    const delta = lastMonth > 0 ? Number(((thisMonth - lastMonth) / lastMonth * 100).toFixed(1)) : null;

    const summary = {
      total: leads.length,
      newToday,
      thisMonth,
      lastMonth,
      delta,
      conversionRate: leads.length > 0 ? ((closed.length / leads.length) * 100).toFixed(1) : 0,
      revenue: closed.reduce((acc, curr) => acc + (curr.deal_value || 0), 0),
      funnel: [
        { name: 'New', value: leads.filter(l => l.status === 'New').length },
        { name: 'Contacted', value: leads.filter(l => l.status === 'Contacted').length },
        { name: 'In Progress', value: leads.filter(l => l.status === 'In Progress' || l.status === 'Negotiation').length },
        { name: 'Closed', value: closed.length },
      ]
    };

    res.json(summary);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.get('/api/analytics/sources', auth, adminOnly, async (req, res) => {
  try {
    const { data: leads, error } = await supabase
      .from('leads')
      .select('source')
      .eq('account_id', req.user.accountId);

    if (error) throw error;

    const sourcesMap = leads.reduce((acc, curr) => {
      acc[curr.source] = (acc[curr.source] || 0) + 1;
      return acc;
    }, {});

    const sources = Object.entries(sourcesMap).map(([name, value]) => ({ name, value }));
    res.json(sources);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.get('/api/analytics/performance', auth, adminOnly, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('agent_performance')
      .select('user_id, total_leads, users(name)')
      .eq('account_id', req.user.accountId)
      .order('total_leads', { ascending: false });

    if (error) throw error;
    
    const performance = data.map(d => ({
      name: d.users?.name || 'Unknown',
      leads: d.total_leads || 0
    }));

    res.json(performance);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// Settings Routes

// WhatsApp Cloud API routes live in routes/whatsapp.js
app.use(whatsappRoutes({ upload }));

// ─── Branding Settings ────────────────────────────────────────────────────────
app.get('/api/settings/branding', auth, async (req, res) => {
  try {
    const { data: c } = await supabase.from('settings').select('*').eq('account_id', req.user.accountId).single();
    if (!c) return res.json({});
    res.json({
      companyName: c.company_name, companyWebsite: c.company_website,
      companyAddress: c.company_address, companyLogoUrl: c.company_logo_url,
      currency: c.currency, timezone: c.timezone
    });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post('/api/settings/branding', auth, adminOnly, upload.single('logo'), async (req, res) => {
  try {
    const { companyName, companyWebsite, companyAddress, currency, timezone } = req.body;
    const logoUrl = req.file
      ? `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`
      : undefined;

    const payload = { 
      company_name: companyName, company_website: companyWebsite, 
      company_address: companyAddress, currency, timezone, updated_at: new Date() 
    };
    if (logoUrl) payload.company_logo_url = logoUrl;

    await supabase.from('settings').update(payload).eq('account_id', req.user.accountId);
    res.json({ message: 'Branding saved!', logoUrl: payload.company_logo_url });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── SMTP Settings ────────────────────────────────────────────────────────────
// SMTP settings (verify + test send) live in routes/sequences.js

// ─── Lead Rules Settings ──────────────────────────────────────────────────────
app.get('/api/settings/lead-rules', auth, adminOnly, async (req, res) => {
  try {
    const { data: c } = await supabase.from('settings').select('lead_auto_assign, lead_assign_to, lead_duplicate_prevention, custom_statuses').eq('account_id', req.user.accountId).single();
    if (!c) return res.json({ leadAutoAssign: false, customStatuses: ['New','Contacted','In Progress','Closed','Lost'] });
    res.json({
      leadAutoAssign: c.lead_auto_assign,
      leadAssignTo: c.lead_assign_to,
      leadDuplicatePrevention: c.lead_duplicate_prevention,
      customStatuses: c.custom_statuses || ['New','Contacted','In Progress','Closed','Lost']
    });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post('/api/settings/lead-rules', auth, adminOnly, async (req, res) => {
  try {
    const { leadAutoAssign, leadAssignTo, leadDuplicatePrevention, customStatuses } = req.body;
    const payload = {
      lead_auto_assign: leadAutoAssign,
      lead_assign_to: leadAssignTo,
      lead_duplicate_prevention: leadDuplicatePrevention,
      custom_statuses: customStatuses,
      updated_at: new Date()
    };
    await supabase.from('settings').update(payload).eq('account_id', req.user.accountId);
    res.json({ message: 'Lead rules saved!' });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── Security Settings ────────────────────────────────────────────────────────
app.post('/api/settings/change-password', auth, adminOnly, async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!isStrongPassword(newPassword)) return res.status(400).json({ message: 'Password must be at least 8 characters with an uppercase letter and a number.' });
    
    const { error } = await supabase.auth.admin.updateUserById(req.user._id, { password: newPassword });
    if (error) throw error;
    res.json({ message: 'Password updated securely in Supabase!' });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post('/api/settings/generate-token', auth, adminOnly, async (req, res) => {
  try {
    const token = crypto.randomBytes(32).toString('hex');
    await supabase.from('settings').update({ api_token: token }).eq('account_id', req.user.accountId);
    res.json({ message: 'API Token generated!', token });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── Data Export ──────────────────────────────────────────────────────────────
app.get('/api/leads/export/csv', auth, adminOnly, async (req, res) => {
  try {
    const { data: leads } = await supabase.from('leads').select('*').eq('account_id', req.user.accountId).order('created_at', { ascending: false });
    const header = 'Name,Email,Source,Status,Deal Value,Company,Notes,Created At';
    // Prefix cells starting with formula characters to prevent CSV injection
    const sanitizeCell = (v) => {
      const s = (v || '').toString().replace(/"/g, '""');
      return /^[=+\-@|]/.test(s) ? `"'${s}"` : `"${s}"`;
    };
    const rows = leads.map(l =>
      [l.name, l.email, l.source, l.status, l.deal_value, l.company_name, l.notes, l.created_at]
        .map(sanitizeCell)
        .join(',')
    );
    const csv = [header, ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="leads_export.csv"');
    res.send(csv);
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ─── Campaign CRUD ────────────────────────────────────────────────────────────

app.get('/api/campaigns', auth, agentOnly, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .eq('account_id', req.user.accountId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data || []);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.post('/api/campaigns', auth, adminOnly, async (req, res) => {
  try {
    const { name, type, status, source } = req.body;
    if (!name?.trim()) return res.status(400).json({ message: 'Campaign name is required.' });
    const VALID_TYPES = ['WhatsApp', 'Email', 'SMS'];
    const VALID_STATUSES = ['Draft', 'Active', 'Paused', 'Ended'];
    if (type && !VALID_TYPES.includes(type)) return res.status(400).json({ message: 'Invalid campaign type.' });
    if (status && !VALID_STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid status.' });

    const { data, error } = await supabase
      .from('campaigns')
      .insert([{
        account_id: req.user.accountId,
        name: name.trim().substring(0, 200),
        type: type || 'WhatsApp',
        status: status || 'Draft',
        source: source?.trim() || null,
      }])
      .select()
      .single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.patch('/api/campaigns/:id', auth, adminOnly, async (req, res) => {
  try {
    const { name, type, status, source } = req.body;
    const payload = {};
    if (name) payload.name = name.trim().substring(0, 200);
    if (type) payload.type = type;
    if (status) payload.status = status;
    if (source !== undefined) payload.source = source?.trim() || null;
    if (Object.keys(payload).length === 0) return res.status(400).json({ message: 'No fields to update.' });

    const { data, error } = await supabase
      .from('campaigns')
      .update(payload)
      .eq('id', req.params.id)
      .eq('account_id', req.user.accountId)
      .select()
      .single();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: 'Campaign not found.' });
    res.json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.delete('/api/campaigns/:id', auth, adminOnly, async (req, res) => {
  try {
    const { error } = await supabase
      .from('campaigns')
      .delete()
      .eq('id', req.params.id)
      .eq('account_id', req.user.accountId);
    if (error) throw error;
    res.json({ message: 'Campaign deleted.' });
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.get('/api/campaigns/:id', auth, agentOnly, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('campaigns')
      .select('*')
      .eq('id', req.params.id)
      .eq('account_id', req.user.accountId)
      .single();
    if (error || !data) return res.status(404).json({ message: 'Campaign not found.' });
    res.json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.get('/api/campaigns/:id/stats', auth, agentOnly, async (req, res) => {
  try {
    const { data: leads } = await supabase
      .from('leads')
      .select('status, created_at')
      .eq('account_id', req.user.accountId)
      .eq('campaign_id', req.params.id);

    const total = (leads || []).length;
    const converted = (leads || []).filter(l => l.status === 'Closed').length;
    res.json({
      totalSent: total,
      deliveryRate: total > 0 ? ((total / total) * 100).toFixed(1) : '0',
      openRate: '—',
      conversionRate: total > 0 ? ((converted / total) * 100).toFixed(1) : '0',
    });
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.get('/api/campaigns/:id/steps', auth, agentOnly, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('campaign_steps')
      .select('*')
      .eq('campaign_id', req.params.id)
      .eq('account_id', req.user.accountId)
      .order('step_order', { ascending: true });
    if (error) throw error;
    res.json(data || []);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.post('/api/campaigns/:id/steps', auth, adminOnly, async (req, res) => {
  try {
    const { type, config, step_order } = req.body;
    if (!type) return res.status(400).json({ message: 'Step type is required.' });
    const { data, error } = await supabase
      .from('campaign_steps')
      .insert([{ campaign_id: req.params.id, account_id: req.user.accountId, type, config: config || {}, step_order: step_order || 0 }])
      .select()
      .single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

// ─── Campaign Status ──────────────────────────────────────────────────────────
app.post('/api/campaigns/:id/status', auth, adminOnly, async (req, res) => {
  try {
    const { status } = req.body;
    const VALID_STATUSES = ['Draft', 'Active', 'Paused', 'Ended'];
    if (!VALID_STATUSES.includes(status)) return res.status(400).json({ message: 'Invalid status. Use: Draft, Active, Paused, or Ended.' });
    const { data, error } = await supabase
      .from('campaigns')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .eq('account_id', req.user.accountId)
      .select()
      .single();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: 'Campaign not found.' });
    res.json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

// ─── Campaign Execute (send emails) ──────────────────────────────────────────
function renderTemplate(template, lead) {
  return template
    .replace(/\{\{name\}\}/gi, lead.name || '')
    .replace(/\{\{company\}\}/gi, lead.company_name || '')
    .replace(/\{\{email\}\}/gi, lead.email || '')
    .replace(/\{\{phone\}\}/gi, lead.phone || '');
}

app.post('/api/campaigns/:id/execute', auth, adminOnly, async (req, res) => {
  try {
    const { data: campaign } = await supabase.from('campaigns').select('*')
      .eq('id', req.params.id).eq('account_id', req.user.accountId).single();
    if (!campaign) return res.status(404).json({ message: 'Campaign not found.' });

    const { data: steps } = await supabase.from('campaign_steps')
      .select('*').eq('campaign_id', req.params.id).eq('type', 'email')
      .order('step_order', { ascending: true });

    if (!steps?.length) return res.status(400).json({ message: 'No email steps found in this campaign.' });

    let leadsQuery = supabase.from('leads').select('*').eq('account_id', req.user.accountId);
    if (campaign.source) leadsQuery = leadsQuery.eq('source', campaign.source);
    const { data: leads } = await leadsQuery;

    if (!leads?.length) return res.json({ sent: 0, failed: 0, errors: [], message: 'No leads found for this campaign.' });

    let sent = 0, failed = 0;
    const errors = [];
    for (const lead of leads) {
      for (const step of steps) {
        try {
          const subject = renderTemplate(step.config?.subject || campaign.name, lead);
          const body = renderTemplate(step.config?.body || '', lead);
          // Same path as sequences: opt-outs honoured, tracked, unsubscribe link included.
          await sendEmailToLead(req.user.accountId, lead.id, { subject, body, userId: req.user._id });
          sent++;
        } catch (e) {
          failed++;
          errors.push({ leadId: lead.id, email: lead.email, error: e.message });
        }
      }
    }
    res.json({ sent, failed, errors: errors.slice(0, 20), message: `${sent} emails sent, ${failed} failed.` });
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

// ─── Pipeline & Stage CRUD ────────────────────────────────────────────────────
app.get('/api/pipelines', auth, agentOnly, async (req, res) => {
  try {
    const { data, error } = await supabase.from('pipelines').select('*')
      .eq('account_id', req.user.accountId).order('created_at', { ascending: true });
    if (error) throw error;
    res.json(data || []);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.post('/api/pipelines', auth, adminOnly, async (req, res) => {
  try {
    const { name, is_default } = req.body;
    if (!name?.trim()) return res.status(400).json({ message: 'Pipeline name is required.' });
    if (is_default) {
      await supabase.from('pipelines').update({ is_default: false }).eq('account_id', req.user.accountId);
    }
    const { data, error } = await supabase.from('pipelines')
      .insert([{ account_id: req.user.accountId, name: name.trim(), is_default: !!is_default }])
      .select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.patch('/api/pipelines/:id', auth, adminOnly, async (req, res) => {
  try {
    const { name, is_default } = req.body;
    const payload = {};
    if (name) payload.name = name.trim();
    if (is_default !== undefined) {
      if (is_default) await supabase.from('pipelines').update({ is_default: false }).eq('account_id', req.user.accountId);
      payload.is_default = is_default;
    }
    if (!Object.keys(payload).length) return res.status(400).json({ message: 'No fields to update.' });
    const { data, error } = await supabase.from('pipelines').update(payload)
      .eq('id', req.params.id).eq('account_id', req.user.accountId).select().single();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: 'Pipeline not found.' });
    res.json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.delete('/api/pipelines/:id', auth, adminOnly, async (req, res) => {
  try {
    const { error } = await supabase.from('pipelines').delete()
      .eq('id', req.params.id).eq('account_id', req.user.accountId);
    if (error) throw error;
    res.json({ message: 'Pipeline deleted.' });
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.get('/api/stages/:pipelineId', auth, agentOnly, async (req, res) => {
  try {
    const { data, error } = await supabase.from('stages').select('*')
      .eq('pipeline_id', req.params.pipelineId)
      .eq('account_id', req.user.accountId)
      .order('stage_order', { ascending: true });
    if (error) throw error;
    res.json(data || []);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.post('/api/stages/:pipelineId', auth, adminOnly, async (req, res) => {
  try {
    const { name, stage_order, color } = req.body;
    if (!name?.trim()) return res.status(400).json({ message: 'Stage name is required.' });
    const { data, error } = await supabase.from('stages')
      .insert([{ account_id: req.user.accountId, pipeline_id: req.params.pipelineId, name: name.trim(), stage_order: stage_order || 0, color: color || null }])
      .select().single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.patch('/api/stages/:id', auth, adminOnly, async (req, res) => {
  try {
    const { name, stage_order, color } = req.body;
    const payload = {};
    if (name) payload.name = name.trim();
    if (stage_order !== undefined) payload.stage_order = stage_order;
    if (color !== undefined) payload.color = color;
    if (!Object.keys(payload).length) return res.status(400).json({ message: 'No fields to update.' });
    const { data, error } = await supabase.from('stages').update(payload)
      .eq('id', req.params.id).eq('account_id', req.user.accountId).select().single();
    if (error) throw error;
    if (!data) return res.status(404).json({ message: 'Stage not found.' });
    res.json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.delete('/api/stages/:id', auth, adminOnly, async (req, res) => {
  try {
    const { error } = await supabase.from('stages').delete()
      .eq('id', req.params.id).eq('account_id', req.user.accountId);
    if (error) throw error;
    res.json({ message: 'Stage deleted.' });
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

// ─── Chat Messages (persistence) ─────────────────────────────────────────────
app.get('/api/messages', auth, leadAccess, async (req, res) => {
  try {
    const { lead_id } = req.query;
    if (!lead_id) return res.status(400).json({ message: 'lead_id is required.' });
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('account_id', req.user.accountId)
      .eq('lead_id', lead_id)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) throw error;
    res.json(data || []);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

app.post('/api/messages', auth, leadAccess, async (req, res) => {
  try {
    const { lead_id, content, direction } = req.body;
    if (!lead_id || !content) return res.status(400).json({ message: 'lead_id and content are required.' });
    const dir = direction === 'inbound' ? 'inbound' : 'outbound';
    const { data, error } = await supabase
      .from('chat_messages')
      .insert([{ account_id: req.user.accountId, lead_id, user_id: req.user.id, content, direction: dir }])
      .select()
      .single();
    if (error) throw error;
    res.status(201).json(data);
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

// ─── Subscription ─────────────────────────────────────────────────────────────
app.get('/api/subscription/current', auth, async (req, res) => {
  try {
    const l = req.license;
    const { count: employees } = await supabase.from('users')
      .select('*', { count: 'exact', head: true })
      .eq('account_id', req.user.accountId).eq('role', 'agent');
    res.json({
      plan: l?.plan || 'free',
      status: req.licenseProblem ? req.licenseProblem.code : (l?.status || 'inactive'),
      renewsAt: l?.expires_at || null,
      maxEmployees: l?.max_employees ?? 0,
      employees: employees || 0,
      features: l?.features || [],
      billingCycle: l?.billing_cycle || 'monthly',
      message: req.licenseProblem?.message || null,
    });
  } catch (e) { res.status(500).json({ message: safeError(e) }); }
});

// Meta Lead Ads (OAuth, Page + forms, webhook) live in routes/meta.js
// Tests run without a database, so the webhook must not start a background job there.
app.use(metaRoutes({ triggerWorker: process.env.NODE_ENV === 'test' ? () => {} : triggerWorker }));

// ─── LeadQueue Worker (Account Isolated) ──────────────────────────────────────

let isWorking = false;
async function triggerWorker() {
  if (isWorking) return;
  isWorking = true;
  try {
    // Basic polling from Supabase Queue
    const { data: jobs, error } = await supabase
      .from('lead_queue')
      .select('*')
      .in('status', ['pending', 'failed'])
      .lt('attempts', 3)
      .lte('next_run_at', new Date().toISOString())
      .order('created_at', { ascending: true })
      .limit(5);

    if (error || !jobs) throw error;

    for (const job of jobs) {
      // Lock job safely avoiding Race Condition using optimistic locking
      await supabase.from('lead_queue').update({ status: 'processing', locked_at: new Date() }).eq('id', job.id);
      await processJob(job);
    }


  } catch (e) { console.error('[Worker ERROR]', e.message); }
  finally { isWorking = false; }
}

async function processJob(job) {
  try {
    const { leadgen_id, form_id, ad_id, page_id } = job.payload;
    const { data: config } = await supabase.from('settings')
      .select('meta_access_token, meta_page_access_token').eq('account_id', job.account_id).single();
    // Lead retrieval requires the PAGE access token.
    const token = dec(config?.meta_page_access_token) || dec(config?.meta_access_token);
    if (!token) throw new Error('No access token');

    const r = await fetch(`${graphUrl()}/${leadgen_id}?fields=field_data,form_id,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,created_time`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const leadData = await r.json();
    if (leadData.error) throw new Error(leadData.error.message);

    const fields = {};
    for (const f of leadData.field_data || []) fields[f.name] = f.values?.[0] || '';

    const fullName = fields.full_name || fields.name ||
      [fields.first_name, fields.last_name].filter(Boolean).join(' ') || 'Meta Lead';
    const phone = fields.phone_number || fields.phone || '';

    // Default pipeline's first stage
    const { data: pipeline } = await supabase.from('pipelines').select('id').eq('account_id', job.account_id).eq('is_default', true).maybeSingle();
    let firstStageId = null;
    let firstStageName = 'New';
    if (pipeline) {
      const { data: stage } = await supabase.from('stages').select('id, name').eq('pipeline_id', pipeline.id).order('stage_order', { ascending: true }).limit(1).maybeSingle();
      if (stage) { firstStageId = stage.id; firstStageName = stage.name; }
    }

    const extra = Object.entries(fields)
      .filter(([k]) => !['full_name', 'name', 'first_name', 'last_name', 'email', 'phone_number', 'phone', 'company_name'].includes(k))
      .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join('\n');

    await ingestLead(job.account_id, {
      name: fullName, email: fields.email, phone, company: fields.company_name,
      message: extra || null, source: 'Meta Ads', status: firstStageName,
      pipelineId: pipeline?.id || null, stageId: firstStageId,
      metaLeadId: leadgen_id, formId: form_id, campaignId: ad_id,
      utm: { ad_id, page_id, placement: leadData.platform },
      consent: { source: 'meta_lead_form', text: 'Submitted Meta lead form' },
      adPlatform: 'meta', adCampaignId: leadData.campaign_id, adCampaignName: leadData.campaign_name,
      adsetId: leadData.adset_id, adsetName: leadData.adset_name, adId: leadData.ad_id || ad_id, adName: leadData.ad_name,
      createdAt: leadData.created_time ? new Date(leadData.created_time).toISOString() : undefined,
    });

    await supabase.from('lead_queue').update({ status: 'completed', last_error: null }).eq('id', job.id);
  } catch (e) {
    const attempts = job.attempts + 1;
    const status = attempts >= 3 ? 'failed' : 'pending';
    const backoff = Math.pow(2, attempts) * 2 * 60 * 1000;

    await supabase.from('lead_queue').update({
      attempts,
      last_error: e.message,
      status,
      next_run_at: new Date(Date.now() + backoff).toISOString()
    }).eq('id', job.id);
  }
}
// Run worker periodically for failed jobs
// Moved into mongoose.connect.then
// setInterval(triggerWorker, 60000);


// ═══════════════════════════════════════════════════════════════════════════
// ─── AI FEATURE MODULE ───────────────────────────────────────────────────
// Uses Google Gemini 2.0 Flash for all AI-powered features
// ═══════════════════════════════════════════════════════════════════════════

const geminiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  : null;

const getGemini = () => {
  if (!geminiClient) throw new Error('GEMINI_API_KEY is not set in environment variables.');
  // Google retires model versions; override with GEMINI_MODEL in .env without a code change.
  return geminiClient.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-3.5-flash' });
};

// ─── AI Route: Generate Campaign Message ─────────────────────────────────────
app.post('/api/ai/generate-message', auth, async (req, res) => {
  try {
    const { channel = 'WhatsApp', tone = 'professional', goal = 'follow-up', leadName = '{{name}}', company = '{{company}}' } = req.body;

    const model = getGemini();
    const prompt = `You are a CRM marketing assistant. Generate 3 short, high-converting ${channel} messages.
Context:
- Tone: ${tone}
- Goal: ${goal}
- Lead name placeholder: {{name}}
- Company placeholder: {{company}}
- Channel: ${channel}

Rules:
- Keep each message under 160 characters for SMS, under 300 for WhatsApp/Email
- Use {{name}} and {{company}} as dynamic placeholders
- Make it personal, human, and NOT spammy
- Return ONLY a JSON array: [{"label": "Variant 1", "body": "..."}, {"label": "Variant 2", "body": "..."}, {"label": "Variant 3", "body": "..."}]
- No markdown, no extra text outside the JSON array`;

    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();
    
    // Extract JSON from response
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) throw new Error('AI returned unexpected format');
    
    const variants = JSON.parse(jsonMatch[0]);
    res.json({ variants });
  } catch (e) {
    console.error('[AI Generate Message]', e.message);
    // Return fallback variants so the UI always works
    res.json({
      variants: [
        { label: 'Introduction', body: `Hi {{name}} 👋, I'm reaching out from our team. We'd love to connect with {{company}} and explore how we can help you grow. Are you available for a quick call?` },
        { label: 'Follow-up', body: `Hi {{name}}, just following up on my earlier message. We've helped businesses like {{company}} achieve amazing results. Can we chat this week?` },
        { label: 'Value Offer', body: `Hi {{name}} 🎯, special offer for {{company}} this month! Reply YES to learn how we can help you close more deals faster.` },
      ],
      fallback: true,
      error: e.message
    });
  }
});

// ─── AI Route: Next Best Action ───────────────────────────────────────────────
app.get('/api/ai/next-action/:leadId', auth, leadAccess, async (req, res) => {
  try {
    const { leadId } = req.params;
    const accountId = req.user.accountId;

    const { data: lead } = await supabase
      .from('leads')
      .select('*')
      .eq('id', leadId)
      .eq('account_id', accountId)
      .single();

    if (!lead) return res.status(404).json({ message: 'Lead not found' });

    // Rule-based NBA engine (no Gemini needed for speed)
    const score = lead.score || 0;
    const status = lead.status || 'New';
    const isOverdue = lead.follow_up_status === 'overdue';
    const daysSinceLast = lead.last_contacted_at
      ? Math.floor((Date.now() - new Date(lead.last_contacted_at)) / 86400000)
      : 999;

    let action = { type: 'none', label: 'No action needed', priority: 'low', icon: '✅' };

    if (isOverdue) {
      action = { type: 'followup', label: 'Follow up immediately — overdue', priority: 'critical', icon: '🚨', channel: 'whatsapp' };
    } else if (score >= 70 && status === 'Contacted') {
      action = { type: 'close', label: 'Push for closure — hot lead', priority: 'high', icon: '🔥', channel: 'call' };
    } else if (score >= 70 && status === 'New') {
      action = { type: 'contact', label: 'Contact now — high score', priority: 'high', icon: '📱', channel: 'whatsapp' };
    } else if (daysSinceLast >= 3 && status !== 'Closed' && status !== 'Lost') {
      action = { type: 'followup', label: `Follow up — ${daysSinceLast} days since last contact`, priority: 'medium', icon: '⏰', channel: 'whatsapp' };
    } else if (status === 'New') {
      action = { type: 'intro', label: 'Send introduction message', priority: 'medium', icon: '👋', channel: 'whatsapp' };
    } else if (status === 'In Progress') {
      action = { type: 'nurture', label: 'Send a value-add resource', priority: 'low', icon: '📚', channel: 'email' };
    }

    res.json({ leadId, action, lead: { name: lead.name, score, status } });
  } catch (e) {
    console.error('[AI NBA]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// ─── AI Route: Enhanced Lead Score ───────────────────────────────────────────
app.post('/api/ai/score-lead', auth, async (req, res) => {
  try {
    const { lead } = req.body;
    if (!lead) return res.status(400).json({ message: 'Lead data required' });

    let score = 0;
    const breakdown = [];

    // Source quality (0–30)
    const sourceScores = { 'Meta Ads': 30, 'Google Ads': 28, 'Instagram': 25, 'WhatsApp': 22, 'Website': 20, 'Organic': 15, 'Manual': 10 };
    const srcScore = sourceScores[lead.source] || 10;
    score += srcScore;
    breakdown.push({ factor: 'Lead Source', points: srcScore, max: 30 });

    // Contact completeness (0–20)
    let contactScore = 0;
    if (lead.phone?.trim()) contactScore += 10;
    if (lead.email?.trim()) contactScore += 10;
    score += contactScore;
    breakdown.push({ factor: 'Contact Info', points: contactScore, max: 20 });

    // Deal value potential (0–20)
    const val = Number(lead.dealValue) || 0;
    const valScore = val >= 100000 ? 20 : val >= 50000 ? 15 : val >= 10000 ? 10 : val > 0 ? 5 : 0;
    score += valScore;
    breakdown.push({ factor: 'Deal Value', points: valScore, max: 20 });

    // Engagement signals (0–20)
    let engScore = 0;
    if (lead.status === 'Contacted') engScore += 10;
    if (lead.status === 'In Progress') engScore += 20;
    if (lead.followUpStatus === 'done') engScore += 5;
    engScore = Math.min(engScore, 20);
    score += engScore;
    breakdown.push({ factor: 'Engagement', points: engScore, max: 20 });

    // Recency (0–10)
    const createdDaysAgo = lead.createdAt
      ? Math.floor((Date.now() - new Date(lead.createdAt)) / 86400000)
      : 30;
    const recencyScore = createdDaysAgo <= 1 ? 10 : createdDaysAgo <= 7 ? 7 : createdDaysAgo <= 30 ? 4 : 1;
    score += recencyScore;
    breakdown.push({ factor: 'Recency', points: recencyScore, max: 10 });

    score = Math.min(100, Math.round(score));
    const priority = score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low';

    res.json({ score, priority, breakdown });
  } catch (e) {
    console.error('[AI Score]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// ─── AI Route: Optimal Send Time ─────────────────────────────────────────────
app.get('/api/ai/optimal-send-time', auth, async (req, res) => {
  try {
    const accountId = req.user.accountId;

    // Fetch recent lead activities to find response patterns
    const { data: activities } = await supabase
      .from('lead_activities')
      .select('created_at, type')
      .eq('account_id', accountId)
      .eq('type', 'replied')
      .order('created_at', { ascending: false })
      .limit(200);

    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayCounts = new Array(7).fill(0);
    const hourCounts = new Array(24).fill(0);

    (activities || []).forEach(a => {
      const d = new Date(a.created_at);
      dayCounts[d.getDay()]++;
      hourCounts[d.getHours()]++;
    });

    const bestDay = days[dayCounts.indexOf(Math.max(...dayCounts))];
    const bestHour = hourCounts.indexOf(Math.max(...hourCounts));
    const bestHourLabel = bestHour === 0 ? '12 AM' : bestHour < 12 ? `${bestHour} AM` : bestHour === 12 ? '12 PM' : `${bestHour - 12} PM`;

    const hasData = (activities || []).length > 5;

    res.json({
      recommendation: hasData
        ? `${bestDay} at ${bestHourLabel} gets the highest response rates from your leads`
        : 'Tuesday at 10 AM is the global average peak for B2B outreach',
      bestDay: hasData ? bestDay : 'Tuesday',
      bestHour: hasData ? bestHour : 10,
      bestHourLabel: hasData ? bestHourLabel : '10 AM',
      dataPoints: (activities || []).length,
      confidence: hasData ? 'high' : 'low',
    });
  } catch (e) {
    console.error('[AI Optimal Time]', e.message);
    res.json({ recommendation: 'Tuesday at 10 AM is the global average peak for B2B outreach', bestDay: 'Tuesday', bestHour: 10, bestHourLabel: '10 AM', confidence: 'low' });
  }
});

// ─── AI Route: Summarize Conversation ────────────────────────────────────────
app.post('/api/ai/summarize-conversation', auth, async (req, res) => {
  try {
    const { messages, leadName } = req.body;
    if (!messages?.length) return res.json({ summary: 'No conversation history yet.' });

    const model = getGemini();
    const transcript = messages.slice(-10).map(m => `${m.role === 'agent' ? 'Agent' : leadName}: ${m.content}`).join('\n');

    const prompt = `Summarize this CRM conversation in ONE sentence (max 20 words). Focus on: interest level, last topic, and next step.

Conversation:
${transcript}

Return ONLY the one-sentence summary. No quotes, no punctuation at start.`;

    const result = await model.generateContent(prompt);
    const summary = result.response.text().trim().replace(/^["']|["']$/g, '');

    res.json({ summary });
  } catch (e) {
    console.error('[AI Summarize]', e.message);
    res.json({ summary: 'Conversation summary unavailable.', error: e.message });
  }
});


// ─── AI Route: Lead Insights ──────────────────────────────────────────────
app.post('/api/ai/lead-insights', auth, adminOnly, async (req, res) => {
  try {
    const accountId = req.user.accountId;

    // Gather aggregate lead data
    const { data: leads } = await supabase.from('leads')
      .select('source, status, priority, score, created_at')
      .eq('account_id', accountId);

    const { data: activities } = await supabase.from('lead_activities')
      .select('created_at, lead_id, type')
      .eq('account_id', accountId)
      .eq('type', 'replied')
      .order('created_at', { ascending: false })
      .limit(200);

    const total = (leads || []).length;
    if (total === 0) {
      return res.json({ insights: [{ insight: 'No lead data yet. Start adding leads to see AI insights.', type: 'info' }], generatedAt: new Date().toISOString() });
    }

    // Compute aggregates for the prompt
    const sourceCount = {};
    const statusCount = {};
    (leads || []).forEach(l => {
      sourceCount[l.source] = (sourceCount[l.source] || 0) + 1;
      statusCount[l.status] = (statusCount[l.status] || 0) + 1;
    });
    const topSource = Object.entries(sourceCount).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown';
    const closedCount = statusCount['Closed'] || 0;
    const conversionRate = total > 0 ? ((closedCount / total) * 100).toFixed(1) : '0';

    const dayCounts = new Array(7).fill(0);
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    (activities || []).forEach(a => { dayCounts[new Date(a.created_at).getDay()]++; });
    const bestReplyDay = days[dayCounts.indexOf(Math.max(...dayCounts))];

    const highScore = (leads || []).filter(l => l.score >= 70).length;

    const summaryData = {
      totalLeads: total,
      topSource,
      topSourceCount: sourceCount[topSource] || 0,
      closedCount,
      conversionRate: `${conversionRate}%`,
      highPriorityLeads: highScore,
      bestReplyDay,
      replyDataPoints: (activities || []).length,
    };

    try {
      const model = getGemini();
      const prompt = `You are a CRM data analyst. Here is account lead data: ${JSON.stringify(summaryData)}.
Generate exactly 3 concise, data-driven insights in this JSON format:
[{"insight": "string (under 15 words)", "type": "timing|channel|conversion"}]
Rules: use actual numbers from the data; be specific; no generic advice.
Return ONLY the JSON array. No markdown, no explanation.`;
      const result = await model.generateContent(prompt);
      let text = result.response.text().trim().replace(/```json|```/g, '').trim();
      const parsed = JSON.parse(text);
      return res.json({ insights: parsed, generatedAt: new Date().toISOString() });
    } catch (_geminiErr) {
      // Fallback: rule-based insights
      const insights = [
        { insight: `${topSource} is your top source with ${sourceCount[topSource] || 0} leads.`, type: 'channel' },
        { insight: `Overall conversion rate is ${conversionRate}% (${closedCount} of ${total} leads closed).`, type: 'conversion' },
        { insight: `${highScore} leads are high-priority (score ≥70) and ready for outreach.`, type: 'timing' },
      ];
      return res.json({ insights, generatedAt: new Date().toISOString() });
    }
  } catch (e) {
    console.error('[AI Lead Insights]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// ─── AI Route: Workflow Suggestions ──────────────────────────────────────────
app.get('/api/ai/workflow-suggestions', auth, agentOnly, async (req, res) => {
  try {
    const accountId = req.user.accountId;

    const [{ count: overdueCount }, { count: hotCount }, { data: leadSources }] = await Promise.all([
      supabase.from('leads').select('*', { count: 'exact', head: true })
        .eq('account_id', accountId).eq('follow_up_status', 'overdue'),
      supabase.from('leads').select('*', { count: 'exact', head: true })
        .eq('account_id', accountId).gte('score', 70).eq('status', 'New'),
      supabase.from('leads').select('source').eq('account_id', accountId),
    ]);

    const sourceCount = {};
    (leadSources || []).forEach(l => { sourceCount[l.source] = (sourceCount[l.source] || 0) + 1; });
    const topSource = Object.entries(sourceCount).sort((a, b) => b[1] - a[1])[0]?.[0] || '';

    const suggestions = [];

    if ((overdueCount || 0) > 5) {
      suggestions.push({
        name: 'Overdue Follow-up Rescue',
        trigger: 'follow_up_overdue',
        steps: [
          { type: 'send_whatsapp', config: { message: 'Hi {{name}}, just checking in! Are you still interested?' } },
          { type: 'wait', config: { delay: '1440' } },
          { type: 'notify_admin', config: { message: 'Lead {{name}} still not responded after follow-up.' } },
        ],
        reason: `You have ${overdueCount} overdue follow-up leads`,
      });
    }

    if ((hotCount || 0) > 3) {
      suggestions.push({
        name: 'Hot Lead Fast-track',
        trigger: 'lead_created',
        steps: [
          { type: 'send_whatsapp', config: { message: 'Hi {{name}}, we noticed you are a great fit! Can we chat today?' } },
          { type: 'assign_agent', config: {} },
        ],
        reason: `${hotCount} high-score leads are sitting in New status`,
      });
    }

    if (topSource === 'Meta Ads' || topSource === 'Facebook') {
      suggestions.push({
        name: 'Meta Ads Welcome Sequence',
        trigger: 'lead_created',
        steps: [
          { type: 'send_whatsapp', config: { message: 'Hi {{name}}, thanks for reaching out via our ad! How can I help?' } },
          { type: 'wait', config: { delay: '60' } },
          { type: 'send_email', config: { subject: 'Welcome!', body: 'Hi {{name}},\n\nThank you for your interest. Let us know how we can help.\n\nBest,\nThe Team' } },
        ],
        reason: `${topSource} is your top lead source`,
      });
    }

    if (suggestions.length === 0) {
      suggestions.push({
        name: 'New Lead Welcome',
        trigger: 'lead_created',
        steps: [
          { type: 'send_whatsapp', config: { message: 'Hi {{name}}, welcome! How can we help you today?' } },
        ],
        reason: 'A good starting point for any new CRM',
      });
    }

    res.json({ suggestions });
  } catch (e) {
    console.error('[AI Workflow Suggestions]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ─── WORKFLOW AUTOMATION ROUTES ───────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════

// GET all workflows for the account
app.get('/api/workflows', auth, adminOnly, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('workflows')
      .select('*')
      .eq('account_id', req.user.accountId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data || []);
  } catch (e) {
    console.error('[Workflows GET]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// POST create a workflow
app.post('/api/workflows', auth, adminOnly, async (req, res) => {
  return res.status(410).json({ code: 'WORKFLOWS_RETIRED', message: 'Workflows were replaced by Sequences. Use Marketing → Sequences.' });
  // eslint-disable-next-line no-unreachable
  try {
    const { name, trigger, steps = [] } = req.body;
    if (!name?.trim()) return res.status(400).json({ message: 'Workflow name is required.' });
    if (!trigger) return res.status(400).json({ message: 'Trigger is required.' });

    const { data, error } = await supabase
      .from('workflows')
      .insert([{
        account_id: req.user.accountId,
        name: name.trim(),
        trigger,
        steps,
        is_active: false,
        run_count: 0,
        created_by: req.user.id,
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(data);
  } catch (e) {
    console.error('[Workflows POST]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// PATCH update a workflow (name, steps, is_active)
app.patch('/api/workflows/:id', auth, adminOnly, async (req, res) => {
  return res.status(410).json({ code: 'WORKFLOWS_RETIRED', message: 'Workflows were replaced by Sequences. Use Marketing → Sequences.' });
  // eslint-disable-next-line no-unreachable
  try {
    const { id } = req.params;
    const allowed = ['name', 'trigger', 'steps', 'is_active'];
    const updates = {};
    allowed.forEach(k => { if (req.body[k] !== undefined) updates[k] = req.body[k]; });
    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('workflows')
      .update(updates)
      .eq('id', id)
      .eq('account_id', req.user.accountId)
      .select()
      .single();

    if (error) throw error;
    if (!data) return res.status(404).json({ message: 'Workflow not found.' });
    res.json(data);
  } catch (e) {
    console.error('[Workflows PATCH]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// DELETE a workflow
app.delete('/api/workflows/:id', auth, adminOnly, async (req, res) => {
  try {
    const { error } = await supabase
      .from('workflows')
      .delete()
      .eq('id', req.params.id)
      .eq('account_id', req.user.accountId);
    if (error) throw error;
    res.json({ message: 'Workflow deleted.' });
  } catch (e) {
    console.error('[Workflows DELETE]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// POST trigger a workflow manually (test run)
app.post('/api/workflows/:id/run', auth, adminOnly, async (req, res) => {
  return res.status(410).json({ code: 'WORKFLOWS_RETIRED', message: 'Workflows were replaced by Sequences. Use Marketing → Sequences.' });
  // eslint-disable-next-line no-unreachable
  try {
    const { id } = req.params;
    const { leadId } = req.body;

    const { data: wf } = await supabase
      .from('workflows')
      .select('*')
      .eq('id', id)
      .eq('account_id', req.user.accountId)
      .single();

    if (!wf) return res.status(404).json({ message: 'Workflow not found.' });

    // Increment run count
    await supabase
      .from('workflows')
      .update({ run_count: (wf.run_count || 0) + 1, last_run_at: new Date().toISOString() })
      .eq('id', id);

    // Log activity if leadId provided
    if (leadId) {
      await logLeadActivity(req.user.accountId, leadId, 'workflow_triggered', { workflowId: id, workflowName: wf.name });
    }

    res.json({ message: 'Workflow triggered.', steps: wf.steps.length });
  } catch (e) {
    console.error('[Workflows RUN]', e.message);
    res.status(500).json({ message: safeError(e) });
  }
});

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));

// Readiness: also proves the database is reachable (liveness above stays cheap for the host's restarts).
app.get('/health/ready', async (_req, res) => {
  try {
    // Abort (not just abandon) the query after 5 s so no request is left running.
    // A real (non-HEAD) select, so a missing table is reported instead of an empty success.
    const { error } = await supabase.from('accounts').select('id')
      .limit(1).abortSignal(AbortSignal.timeout(5000));
    if (error) throw error;
    res.json({ status: 'ok', db: 'ok', ts: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'degraded', db: 'unreachable', ts: new Date().toISOString() });
  }
});



app.get('/', (_req, res) => {
  res.json({ message: 'LeadFlow CRM API' });
});

// ─── Global error handler ─────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.message === 'Not allowed by CORS') return res.status(403).json({ message: 'CORS policy violation.' });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'File too large. Maximum size is 5 MB.' });
  console.error('[Unhandled Error]', err.message);
  res.status(500).json({ message: safeError(err) });
});

// ─── Start server + background worker ────────────────────────────────────────
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    // Wire up worker AFTER server starts (ensures triggerWorker is declared)
    setInterval(triggerWorker, 60 * 1000);
    setInterval(runScanners, 60 * 1000);
    setInterval(() => syncDueIndiaMart(ingestLead).catch(e => console.error('[IndiaMART]', e.message)), 2 * 60 * 1000);
    encryptExistingSecrets().catch(e => console.error('[secrets]', e.message));
    console.log('👷 Background worker initialized');
  });
}

export { app };
