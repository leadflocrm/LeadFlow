import { Router } from 'express';
import multer from 'multer';
import supabase from '../config/supabaseClient.js';
import { auth } from '../middleware/auth.js';
import { adminOnly } from '../middleware/role.js';
import {
  adsOverview, createAd, createLeadForm, searchTargeting, setupStatus, updateCampaign, uploadAdImage,
} from '../services/adsManager.js';

const image = multer({
  storage: multer.memoryStorage(), // goes straight to Meta, never written to disk
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (['image/jpeg', 'image/png'].includes(file.mimetype)
    ? cb(null, true) : cb(Object.assign(new Error('Use a JPG or PNG image.'), { status: 400 }))),
}).single('image');

const uploadImage = (req, res, next) => image(req, res, (err) => {
  if (!err) return next();
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Image is too large. Use one under 5 MB.' });
  res.status(400).json({ message: err.status ? err.message : 'Could not read that image.' });
});

// Run a handler; messages written for the user (status set) pass through, anything else is hidden.
const run = (fn) => async (req, res) => {
  try { res.json(await fn(req)); } catch (e) {
    if (!e.status) console.error('[Ads Manager]', e.message);
    res.status(e.status || 500).json({ message: e.status ? e.message : 'An unexpected error occurred.' });
  }
};

export default function adsManagerRoutes() {
  const router = Router();
  const guard = [auth, adminOnly]; // ads spend the company's money: managers only

  router.get('/api/meta/ads/setup', guard, run((req) => setupStatus(req.user.accountId, {
    platformApp: !!(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.META_REDIRECT_URI),
  })));

  router.get('/api/meta/ads/overview', guard, run((req) => {
    const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    return adsOverview(req.user.accountId, days);
  }));

  router.get('/api/meta/ads/search', guard, run((req) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q.length < 2) return [];
    return searchTargeting(req.user.accountId, req.query.kind === 'interests' ? 'interests' : 'places', q);
  }));

  router.get('/api/meta/ads/forms', guard, run(async (req) => {
    const { data, error } = await supabase.from('meta_forms').select('form_id, form_name, is_active')
      .eq('account_id', req.user.accountId).order('updated_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(f => ({ id: f.form_id, name: f.form_name, importing: f.is_active }));
  }));
  router.post('/api/meta/ads/forms', guard, run((req) => createLeadForm(req.user.accountId, req.body)));

  router.post('/api/meta/ads/image', guard, uploadImage, run((req) => {
    if (!req.file) throw Object.assign(new Error('Choose an image.'), { status: 400 });
    return uploadAdImage(req.user.accountId, req.file.buffer);
  }));

  router.post('/api/meta/ads', guard, run((req) => createAd(req.user.accountId, req.body)));
  router.patch('/api/meta/ads/campaigns/:id', guard, run((req) => updateCampaign(req.user.accountId, req.params.id, req.body)));

  return router;
}
