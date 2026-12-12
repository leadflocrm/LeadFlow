import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ClipboardList, Globe, ImagePlus, MapPin, Plus, ThumbsUp, MessageCircle, Share2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { API } from '../engage/utils';
import { formatMoney } from '../../utils/money';
import PageSkeleton from '../ui/PageSkeleton';
import AdsSetup from './AdsSetup';
import LeadFormDialog from './LeadFormDialog';
import '../engage/engage.css';
import './ads.css';

const STEPS = ['Goal', 'Audience', 'Budget', 'Ad', 'Review'];
const CTAS = { LEARN_MORE: 'Learn more', SIGN_UP: 'Sign up', GET_QUOTE: 'Get quote', APPLY_NOW: 'Apply now', SUBSCRIBE: 'Subscribe', DOWNLOAD: 'Download' };
const SPECIAL = { HOUSING: 'Housing or property', EMPLOYMENT: 'Jobs', FINANCIAL_PRODUCTS_SERVICES: 'Loans, insurance or other finance' };
const GENDERS = { all: 'everyone', male: 'men', female: 'women' };
const AGES = Array.from({ length: 48 }, (_, i) => 18 + i);
const people = new Intl.NumberFormat(undefined, { notation: 'compact' });

// Search box that adds Meta's own targeting options (places or interests) as removable tags.
const TagSearch = ({ kind, label, placeholder, selected, onChange, describe }) => {
  const { authFetch } = useAuth();
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null); // { q, items, error }
  const idOf = (x) => x.key || x.id;

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      authFetch(`${API}/api/meta/ads/search?kind=${kind}&q=${encodeURIComponent(term)}`)
        .then(r => alive && setFound({ q: term, items: r.ok ? r.data : [], error: r.ok ? '' : r.data?.message }))
        .catch(() => alive && setFound({ q: term, items: [], error: 'Could not reach the server.' }));
    }, 350);
    return () => { alive = false; clearTimeout(timer); };
  }, [q, kind, authFetch]);

  const show = q.trim().length >= 2 && found?.q === q.trim();
  const options = show ? found.items.filter(x => !selected.some(s => idOf(s) === idOf(x))) : [];
  return (
    <div className="ads-tags">
      <label className="eg-label">{label}
        <input className="eg-input" value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} autoComplete="off" />
      </label>
      {show && (
        <ul className="ads-options">
          {options.map(x => (
            <li key={idOf(x)}><button type="button" onClick={() => { onChange([...selected, x], true); setQ(''); }}>{x.name} <span>{describe(x)}</span></button></li>
          ))}
          {!options.length && <li className="none">{found.error || 'No matches. Try another spelling.'}</li>}
        </ul>
      )}
      {selected.length > 0 && (
        <div className="eg-chips">{selected.map(x => (
          <span className="ads-tag" key={idOf(x)}>{x.name}
            <button type="button" onClick={() => onChange(selected.filter(s => idOf(s) !== idOf(x)))} aria-label={`Remove ${x.name}`}><X size={12} /></button>
          </span>
        ))}</div>
      )}
    </div>
  );
};

const hostOf = (link) => { try { return new URL(link).hostname.replace(/^www\./, ''); } catch { return 'yourwebsite.com'; } };

const Preview = ({ ad, page }) => (
  <aside className="ads-preview" aria-label="Ad preview">
    <p className="ads-preview-label">Preview: Facebook feed</p>
    <div className="fbp">
      <div className="fbp-top"><span className="fbp-avatar">{page.slice(0, 1)}</span><div><strong>{page}</strong><small>Sponsored</small></div></div>
      <p className={`fbp-text ${ad.message ? '' : 'ph'}`}>{ad.message || 'Your main text appears here.'}</p>
      {ad.imageUrl ? <img src={ad.imageUrl} alt="" /> : <div className="fbp-img"><ImagePlus size={28} /></div>}
      <div className="fbp-bar">
        <div>
          <small>{ad.goal === 'traffic' ? hostOf(ad.link) : 'Form on Facebook'}</small>
          <strong className={ad.headline ? '' : 'ph'}>{ad.headline || 'Your headline'}</strong>
          {ad.description && <small>{ad.description}</small>}
        </div>
        <span className="fbp-cta">{CTAS[ad.cta]}</span>
      </div>
      <div className="fbp-foot" aria-hidden="true"><span><ThumbsUp size={14} /> Like</span><span><MessageCircle size={14} /> Comment</span><span><Share2 size={14} /> Share</span></div>
    </div>
    <p className="ads-sub">Meta lays out Instagram and other placements automatically.</p>
  </aside>
);

const START = {
  goal: 'leads', name: '', formId: '', specialCategory: '', places: [{ key: 'IN', name: 'India', type: 'country', country: 'IN' }],
  ageMin: 18, ageMax: 65, gender: 'all', interests: [], expand: true, dailyBudget: '', startAt: '', endAt: '',
  message: '', headline: '', description: '', link: '', cta: 'LEARN_MORE', imageHash: '', imageUrl: '',
};

// How long the ad runs, in ms, counted from now if it starts in the past. Null without an end date.
const runLength = (ad) => (ad.endAt ? new Date(ad.endAt) - Math.max(ad.startAt ? new Date(ad.startAt) : 0, Date.now()) : null);

// First problem on a step, or '' when it is complete. The server checks everything again.
const problem = (step, ad, min, money) => {
  if (step === 0) {
    if (!ad.name.trim()) return 'Give the campaign a name.';
    if (ad.goal === 'leads' && !ad.formId) return 'Choose a lead form, or create one.';
  }
  if (step === 1) {
    if (!ad.places.length) return 'Add at least one location.';
    if (ad.ageMin > ad.ageMax) return 'The youngest age is above the oldest.';
  }
  if (step === 2) {
    if (!(Number(ad.dailyBudget) > 0)) return 'Enter a daily budget.';
    if (Number(ad.dailyBudget) < min) return `Meta’s minimum for this account is ${money(min)} a day.`;
    if (ad.endAt && runLength(ad) < 86400000) return 'The ad must run for at least 24 hours.';
  }
  if (step === 3) {
    if (!ad.imageHash) return 'Upload an image.';
    if (!ad.message.trim()) return 'Write the main text.';
    if (!ad.headline.trim()) return 'Write a headline.';
    if (ad.goal === 'traffic' && !/^https?:\/\/.+\..+/.test(ad.link)) return 'Enter the full website address, starting with https://';
  }
  return '';
};

// A city or state replaces its whole country (and the other way round), so the list always shows exactly where the ad runs.
const withoutOverlap = (places) => {
  const last = places.at(-1);
  if (!last) return places;
  return places.filter(p => p === last || p.country !== last.country || (p.type !== 'country' && last.type !== 'country'));
};

const describePlace = (x) => [{ city: 'City', region: 'State' }[x.type] || 'Country', x.region, x.type !== 'country' && x.countryName].filter(Boolean).join(' · ');

const AdWizard = () => {
  const { authFetch, authFetchForm } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [setup, setSetup] = useState(null);
  const [forms, setForms] = useState([]);
  const [ad, setAd] = useState(START);
  const [step, setStep] = useState(0);
  const [err, setErr] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState('');
  const [newForm, setNewForm] = useState(false);
  const file = useRef(null);
  const set = (patch) => { setErr(''); setAd(a => ({ ...a, ...patch })); };

  useEffect(() => {
    let alive = true;
    Promise.all([authFetch(`${API}/api/meta/ads/setup`), authFetch(`${API}/api/meta/ads/forms`)]).then(([s, f]) => {
      if (!alive) return;
      if (s.ok) setSetup(s.data); else setErr(s.data?.message || 'Could not load your Meta connection.');
      if (f.ok) setForms(f.data);
    }).catch(() => alive && setErr('Could not reach the server.'));
    return () => { alive = false; };
  }, [authFetch]);

  if (!setup) return err ? <div className="eg-page"><p role="alert" className="ads-err">{err}</p></div> : <PageSkeleton variant="form" label="Loading" />;
  if (!setup.ready) return <div className="eg-page"><AdsSetup setup={setup} /></div>;

  const { currency, minDailyBudget } = setup.adAccount;
  const money = (v) => formatMoney(v, currency);
  const form = forms.find(f => f.id === ad.formId);
  const runDays = ad.endAt ? Math.max(1, Math.ceil(runLength(ad) / 86400000)) : null;

  const next = () => {
    const p = problem(step, ad, minDailyBudget, money);
    if (p) return setErr(p);
    setErr(''); setStep(s => s + 1);
  };

  const pickImage = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (!['image/jpeg', 'image/png'].includes(f.type)) return setErr('Use a JPG or PNG image.');
    if (f.size > 5 * 1024 * 1024) return setErr('Image is too large. Use one under 5 MB.');
    setUploading(true); setErr('');
    const body = new FormData(); body.append('image', f);
    const r = await authFetchForm(`${API}/api/meta/ads/image`, { method: 'POST', body }).catch(() => ({ ok: false }));
    setUploading(false);
    if (!r.ok) return setErr(r.data?.message || 'Could not upload the image.');
    set({ imageHash: r.data.hash, imageUrl: URL.createObjectURL(f) });
  };

  const submit = async (publish) => {
    setSending(publish ? 'publish' : 'save'); setErr('');
    const payload = {
      publish, goal: ad.goal, name: ad.name, formId: ad.goal === 'leads' ? ad.formId : null, specialCategory: ad.specialCategory || null,
      dailyBudget: Number(ad.dailyBudget),
      startAt: ad.startAt ? new Date(ad.startAt).toISOString() : null, endAt: ad.endAt ? new Date(ad.endAt).toISOString() : null,
      audience: {
        countries: ad.places.filter(p => p.type === 'country').map(p => p.country),
        places: ad.places.filter(p => p.type !== 'country'),
        ageMin: ad.ageMin, ageMax: ad.ageMax, gender: ad.gender, interests: ad.interests, expand: ad.expand,
      },
      creative: { message: ad.message, headline: ad.headline, description: ad.description, link: ad.link, cta: ad.cta, imageHash: ad.imageHash },
    };
    const r = await authFetch(`${API}/api/meta/ads`, { method: 'POST', body: JSON.stringify(payload) })
      .catch(() => ({ ok: false, data: { message: 'Lost the connection. Check the ads list before trying again, because the ad may have been created.' } }));
    setSending('');
    if (!r.ok) return setErr(r.data?.message || 'Could not create the ad.');
    if (r.data.warning) toast.warning(r.data.message, 10000); else toast.success(r.data.message, 8000);
    navigate('/app/ads');
  };

  const who = ad.specialCategory ? 'ages 18–65+, everyone' : `ages ${ad.ageMin}–${ad.ageMax}${ad.ageMax === 65 ? '+' : ''}, ${GENDERS[ad.gender]}`;
  const review = [
    ['Goal', ad.goal === 'leads' ? `Collect leads with “${form?.name || 'form'}”` : `Website visits to ${ad.link}`],
    ['Campaign', ad.name],
    ['Audience', `${ad.places.map(p => p.name).join(', ')} · ${who}`],
    ad.interests.length && !ad.specialCategory ? ['Interests', ad.interests.map(i => i.name).join(', ')] : null,
    ad.specialCategory ? ['Special category', SPECIAL[ad.specialCategory]] : null,
    ['Budget', `${money(Number(ad.dailyBudget))} a day`],
    ['Runs', `${ad.startAt ? new Date(ad.startAt).toLocaleString() : 'From approval'} → ${ad.endAt ? new Date(ad.endAt).toLocaleString() : 'until you pause it'}`],
    ['Charged to', setup.adAccount.name],
  ].filter(Boolean);

  return (
    <div className="eg-page">
      <Link className="ads-back" to="/app/ads"><ArrowLeft size={14} /> All ads</Link>
      <div className="eg-head"><div><h1>Create an ad</h1></div></div>
      <ol className="ads-steps">{STEPS.map((s, i) => (
        <li key={s} className={i === step ? 'now' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
          <button type="button" disabled={i >= step || !!sending} onClick={() => { setErr(''); setStep(i); }}><span>{i + 1}</span> {s}</button>
        </li>
      ))}</ol>

      <div className="ads-wizard">
        <div className="eg-card"><div className="eg-form ads-form">
          {step === 0 && (<>
            <h2>What should this ad do?</h2>
            <div className="ads-goals">
              <button type="button" aria-pressed={ad.goal === 'leads'} className={ad.goal === 'leads' ? 'on' : ''} onClick={() => set({ goal: 'leads' })}>
                <ClipboardList size={20} /><strong>Collect leads</strong><span>People fill in a form on Facebook or Instagram. Leads arrive in your CRM right away.</span>
              </button>
              <button type="button" aria-pressed={ad.goal === 'traffic'} className={ad.goal === 'traffic' ? 'on' : ''} onClick={() => set({ goal: 'traffic' })}>
                <Globe size={20} /><strong>Get website visits</strong><span>People click through to a page on your website.</span>
              </button>
            </div>
            <label className="eg-label">Campaign name
              <input className="eg-input" value={ad.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Diwali offer, 3 BHK Baner" maxLength={200} />
            </label>
            {ad.goal === 'leads' && (
              <div className="eg-label">Lead form
                <div className="ads-qrow">
                  <select className="eg-input" aria-label="Lead form" value={ad.formId} onChange={e => set({ formId: e.target.value })}>
                    <option value="">{forms.length ? 'Choose a form…' : 'No forms yet'}</option>
                    {forms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                  <button type="button" className="eg-btn" onClick={() => setNewForm(true)}><Plus size={14} /> New form</button>
                </div>
              </div>
            )}
            {ad.goal === 'leads' && form && !form.importing && (
              <p className="ads-warn">Importing is switched off for this form, so its leads won’t reach the CRM. Turn it on in <Link to="/app/settings/meta-ads">Meta Connection</Link>.</p>
            )}
            <label className="eg-label">Is this ad about any of these?
              <select className="eg-input" value={ad.specialCategory} onChange={e => set({ specialCategory: e.target.value })}>
                <option value="">No</option>
                {Object.entries(SPECIAL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <p className="ads-sub">Meta requires this answer and can reject ads or restrict accounts that get it wrong. These ads can’t be narrowed by age, gender or interests.</p>
          </>)}

          {step === 1 && (<>
            <h2>Who should see it?</h2>
            <TagSearch kind="places" label="Locations" placeholder="Search a city, state or country" selected={ad.places} onChange={(places, added) => set({ places: added ? withoutOverlap(places) : places })} describe={describePlace} />
            <p className="ads-sub"><MapPin size={12} /> Cities include 25 km around them. Adding a city or state replaces its whole country.</p>
            {ad.specialCategory ? <p className="ads-warn">{SPECIAL[ad.specialCategory]} ads go to everyone aged 18–65+ in these locations.</p> : (<>
              <div className="ads-row3">
                <label className="eg-label">Youngest
                  <select className="eg-input" value={ad.ageMin} onChange={e => set({ ageMin: Number(e.target.value) })}>{AGES.map(a => <option key={a} value={a}>{a}</option>)}</select>
                </label>
                <label className="eg-label">Oldest
                  <select className="eg-input" value={ad.ageMax} onChange={e => set({ ageMax: Number(e.target.value) })}>{AGES.map(a => <option key={a} value={a}>{a === 65 ? '65+' : a}</option>)}</select>
                </label>
                <label className="eg-label">Gender
                  <select className="eg-input" value={ad.gender} onChange={e => set({ gender: e.target.value })}><option value="all">Everyone</option><option value="female">Women</option><option value="male">Men</option></select>
                </label>
              </div>
              <TagSearch kind="interests" label="Interests (optional)" placeholder="e.g. Real estate, Fitness" selected={ad.interests} onChange={interests => set({ interests })}
                describe={x => (x.size ? `up to ${people.format(x.size)} people` : '')} />
              <label className="ads-check"><input type="checkbox" checked={ad.expand} onChange={e => set({ expand: e.target.checked })} />
                <span>Let Meta reach similar people too (recommended)<small>Age, gender and interests become suggestions. Locations stay fixed.</small></span>
              </label>
            </>)}
          </>)}

          {step === 2 && (<>
            <h2>How much and how long?</h2>
            <label className="eg-label">Daily budget ({currency})
              <input className="eg-input" type="number" min={minDailyBudget || 1} step="any" value={ad.dailyBudget} onChange={e => set({ dailyBudget: e.target.value })} />
            </label>
            <p className="ads-sub">{minDailyBudget ? `Meta’s minimum is ${money(minDailyBudget)} a day. ` : ''}Some days can cost more than this, but Meta balances it out over the week. You pay Meta directly.</p>
            <div className="eg-form-row">
              <label className="eg-label">Start (optional)<input className="eg-input" type="datetime-local" value={ad.startAt} onChange={e => set({ startAt: e.target.value })} /></label>
              <label className="eg-label">End (optional)<input className="eg-input" type="datetime-local" value={ad.endAt} onChange={e => set({ endAt: e.target.value })} /></label>
            </div>
            {ad.endAt
              ? <p className="ads-sub">About {money(Number(ad.dailyBudget || 0) * runDays)} in total over {runDays} day{runDays === 1 ? '' : 's'}.</p>
              : <p className="ads-warn">Without an end date the ad keeps running, and charging, until you pause it.</p>}
          </>)}

          {step === 3 && (<>
            <h2>What should it look like?</h2>
            <input ref={file} type="file" accept="image/jpeg,image/png" onChange={pickImage} aria-label="Ad image" hidden />
            <div className="ads-upload">
              <button type="button" className="eg-btn" onClick={() => file.current.click()} disabled={uploading}><ImagePlus size={14} /> {uploading ? 'Uploading…' : ad.imageHash ? 'Change image' : 'Upload image'}</button>
              <span className="ads-sub">JPG or PNG under 5 MB. Square, 1080 × 1080 works best.</span>
            </div>
            <label className="eg-label">Main text<textarea className="eg-input" rows={4} value={ad.message} onChange={e => set({ message: e.target.value })} maxLength={2000} /></label>
            <p className="ads-sub">{ad.message.length > 125 ? `${ad.message.length} characters. Only about the first 125 show before “See more”.` : 'Put the offer in the first line.'}</p>
            <div className="eg-form-row">
              <label className="eg-label">Headline<input className="eg-input" value={ad.headline} onChange={e => set({ headline: e.target.value })} maxLength={255} /></label>
              <label className="eg-label">Button
                <select className="eg-input" value={ad.cta} onChange={e => set({ cta: e.target.value })}>{Object.entries(CTAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
            </div>
            <label className="eg-label">Description (optional)<input className="eg-input" value={ad.description} onChange={e => set({ description: e.target.value })} maxLength={255} /></label>
            {ad.goal === 'traffic' && (
              <label className="eg-label">Website address<input className="eg-input" type="url" value={ad.link} onChange={e => set({ link: e.target.value })} placeholder="https://" /></label>
            )}
          </>)}

          {step === 4 && (<>
            <h2>Check and publish</h2>
            <dl className="ads-review">{review.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <p className="ads-sub">Publishing sends the ad to Meta for review, usually done within 24 hours. Once approved it starts spending.</p>
          </>)}

          {err && <p role="alert" className="ads-err">{err}</p>}
          <div className="ads-nav">
            {step > 0 ? <button type="button" className="eg-btn" onClick={() => { setErr(''); setStep(s => s - 1); }} disabled={!!sending}>Back</button> : <span />}
            {step < 4 ? <button type="button" className="eg-btn primary" onClick={next} disabled={uploading}>Continue</button> : (
              <div className="eg-actions">
                <button type="button" className="eg-btn" onClick={() => submit(false)} disabled={!!sending}>{sending === 'save' ? 'Saving…' : 'Save paused'}</button>
                <button type="button" className="eg-btn primary" onClick={() => submit(true)} disabled={!!sending}>{sending === 'publish' ? 'Publishing…' : `Publish at ${money(Number(ad.dailyBudget))} a day`}</button>
              </div>
            )}
          </div>
        </div></div>
        <Preview ad={ad} page={setup.page.name} />
      </div>

      {newForm && (
        <LeadFormDialog onClose={() => setNewForm(false)}
          onCreated={(f) => { setForms(x => [{ ...f, importing: true }, ...x]); set({ formId: f.id }); setNewForm(false); }} />
      )}
    </div>
  );
};

export default AdWizard;
