import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, RefreshCw, Pencil, CircleDot, Clock, Pause, XCircle, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { API } from '../engage/utils';
import { formatMoney } from '../../utils/money';
import { CardHead, Kpi, RangeChips, RankBars, TrendChart } from '../ui/Charts';
import PageSkeleton from '../ui/PageSkeleton';
import AdsSetup from './AdsSetup';
import '../engage/engage.css';
import './ads.css';

const STATES = {
  live: [CircleDot, 'Live'], review: [Clock, 'In review'], paused: [Pause, 'Paused'], rejected: [XCircle, 'Rejected'], issue: [AlertTriangle, 'Needs attention'],
};
const PLATFORMS = { facebook: 'Facebook', instagram: 'Instagram', audience_network: 'Audience Network', messenger: 'Messenger', threads: 'Threads', whatsapp: 'WhatsApp' };
const GOALS = { OUTCOME_LEADS: 'Leads', OUTCOME_TRAFFIC: 'Website visits', OUTCOME_SALES: 'Sales', OUTCOME_ENGAGEMENT: 'Engagement', OUTCOME_AWARENESS: 'Awareness', OUTCOME_APP_PROMOTION: 'App installs' };

// One dialog for the two things that change spending: turning a campaign on, and its daily budget.
const ConfirmSpend = ({ kind, campaign, money, currency, onClose, onSave }) => {
  const [budget, setBudget] = useState(campaign.dailyBudget ?? '');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    await onSave(kind === 'start' ? { status: 'ACTIVE' } : { dailyBudget: Number(budget) });
    setBusy(false);
  };
  return (
    <div className="eg-overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form className="eg-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="spend-h">
        <h3 id="spend-h">{kind === 'start' ? `Turn on “${campaign.name}”?` : 'Change daily budget'}</h3>
        {kind === 'start' ? (
          <p className="sub">Meta will start charging your ad account{campaign.dailyBudget ? <>, about <strong>{money(campaign.dailyBudget)}</strong> a day</> : ''}, until you pause it.</p>
        ) : (
          <label className="eg-label">Daily budget ({currency})
            <input className="eg-input" type="number" min="1" step="any" value={budget} onChange={e => setBudget(e.target.value)} required autoFocus />
          </label>
        )}
        <div className="eg-dialog-foot">
          <button type="button" className="eg-btn" onClick={onClose}>Cancel</button>
          <button className="eg-btn primary" disabled={busy}>{kind === 'start' ? 'Turn on' : 'Save budget'}</button>
        </div>
      </form>
    </div>
  );
};

const AdsManager = () => {
  const { authFetch } = useAuth();
  const { toast } = useToast();
  const [setup, setSetup] = useState(null);
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [dialog, setDialog] = useState(null); // { kind, campaign }
  const [saving, setSaving] = useState(null);

  const get = useCallback((path) => authFetch(`${API}/api/meta/ads/${path}`)
    .catch(() => ({ ok: false, data: { message: 'Could not reach the server.' } })), [authFetch]);

  useEffect(() => {
    let alive = true;
    get('setup').then(r => { if (alive) { if (r.ok) setSetup(r.data); else setError(r.data?.message || 'Could not load ads.'); } });
    return () => { alive = false; };
  }, [get]);

  // Reports only need a connected ad account, so they still show while other setup steps are open.
  const canReport = !!(setup?.connected && setup.adAccount);
  useEffect(() => {
    if (!canReport) return undefined;
    let alive = true;
    get(`overview?days=${days}`).then(r => {
      if (!alive) return;
      if (r.ok) { setData(r.data); setError(''); } else setError(r.data?.message || 'Could not load ads.');
    });
    return () => { alive = false; };
  }, [get, canReport, days, tick]);

  const change = async (campaign, patch) => {
    setSaving(campaign.id);
    const r = await authFetch(`${API}/api/meta/ads/campaigns/${campaign.id}`, { method: 'PATCH', body: JSON.stringify(patch) })
      .catch(() => ({ ok: false }));
    setSaving(null); setDialog(null);
    if (!r.ok) return toast.error(r.data?.message || 'Could not update the campaign.');
    toast.success(r.data.message);
    setTick(t => t + 1);
  };

  if (!setup && !error) return <PageSkeleton label="Loading ads" />;

  const t = data?.totals; const p = data?.previous;
  const money = (v, opts) => formatMoney(v, data?.currency, opts);
  const short = (v) => money(v, { compact: true, decimals: 1 });

  return (
    <div className="eg-page">
      <div className="eg-head">
        <div><h1>Facebook & Instagram ads</h1><p>{setup?.adAccount ? `${setup.adAccount.name} · ${setup.page?.name || 'no Page chosen'}` : 'Create ads and see what they bring in.'}</p></div>
        <div className="eg-actions">
          {data && <RangeChips value={days} onChange={setDays} />}
          {data && <button className="eg-btn" onClick={() => setTick(x => x + 1)} aria-label="Refresh"><RefreshCw size={14} /></button>}
          {setup?.ready && <Link className="eg-btn primary" to="/app/ads/new"><Plus size={14} /> Create ad</Link>}
        </div>
      </div>

      {error && <p role="alert" className="ads-err">{error}</p>}
      {setup && !setup.ready && <AdsSetup setup={setup} />}
      {canReport && !data && !error && <PageSkeleton variant="list" label="Loading results from Meta" />}

      {data && (<>
        <div className="kpi-row">
          <Kpi label="Spent" value={money(t.spend)} now={t.spend} before={p.spend} better={null} spark={data.daily} sparkKey="spend" />
          <Kpi label="Leads" value={t.leads.toLocaleString()} now={t.leads} before={p.leads} spark={data.daily} sparkKey="leads" />
          <Kpi label="Cost per lead" value={money(t.cpl)} now={t.cpl} before={p.cpl} better="down" />
          <Kpi label="People reached" value={t.reach.toLocaleString()} now={t.reach} before={p.reach} />
          <Kpi label="Link clicks" value={t.clicks.toLocaleString()} now={t.clicks} before={p.clicks} spark={data.daily} sparkKey="clicks" />
        </div>

        <div className="ads-charts">
          <TrendChart title="Leads per day" data={data.daily} dataKey="leads" name="leads" />
          <TrendChart title="Spend per day" data={data.daily} dataKey="spend" name="spent" fmt={(v) => money(v)} axisFmt={short} />
          <section className="eg-card">
            <CardHead title="Where it was spent" />
            <RankBars rows={data.platforms.map(x => ({
              label: PLATFORMS[x.platform] || x.platform, value: x.spend, text: money(x.spend),
              note: `${x.leads} leads${x.cpl ? ` · ${money(x.cpl)} per lead` : ''}`,
            }))} />
          </section>
        </div>

        <section className="eg-card">
          <CardHead title="Campaigns" to="/app/roi" linkText="Sales from each campaign" />
          {data.campaigns.length === 0 ? (
            <p className="eg-empty">No campaigns yet. {setup.ready && <Link className="ch-link" to="/app/ads/new">Create your first ad</Link>}</p>
          ) : (
            <div className="ads-table-wrap"><table className="ads-table">
              <thead><tr><th>On</th><th>Campaign</th><th>Status</th><th className="n">Daily budget</th><th className="n">Spent</th><th className="n">Leads</th><th className="n">Cost / lead</th><th className="n">Clicks</th><th className="n">CTR</th></tr></thead>
              <tbody>{data.campaigns.map(c => {
                const on = c.status === 'ACTIVE';
                const [StateIcon, label] = STATES[c.state];
                return (
                  <tr key={c.id}>
                    <td><button type="button" role="switch" aria-checked={on} aria-label={`${c.name} on or off`} className={`ads-switch ${on ? 'on' : ''}`} disabled={saving === c.id}
                      onClick={() => (on ? change(c, { status: 'PAUSED' }) : setDialog({ kind: 'start', campaign: c }))}><span /></button></td>
                    <td><div className="ads-name">{c.name}</div><div className="ads-sub">{GOALS[c.objective] || 'Other goal'}</div></td>
                    <td><span className={`ads-state ${c.state}`}><StateIcon size={12} strokeWidth={2.4} aria-hidden="true" /> {label}</span>{c.stateNote && <div className="ads-sub note">{c.stateNote}</div>}</td>
                    <td className="n">{c.budgetEditable
                      ? <button className="ads-budget" onClick={() => setDialog({ kind: 'budget', campaign: c })} aria-label={`Change daily budget of ${c.name}`}>{money(c.dailyBudget)} <Pencil size={12} /></button>
                      : c.dailyBudget ? money(c.dailyBudget) : '—'}</td>
                    <td className="n">{money(c.spend)}</td><td className="n">{c.leads}</td><td className="n">{money(c.cpl)}</td>
                    <td className="n">{c.clicks.toLocaleString()}</td><td className="n">{c.ctr == null ? '—' : `${c.ctr}%`}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </section>
      </>)}

      {dialog && <ConfirmSpend {...dialog} money={money} currency={data.currency} onClose={() => setDialog(null)} onSave={(patch) => change(dialog.campaign, patch)} />}
    </div>
  );
};

export default AdsManager;
