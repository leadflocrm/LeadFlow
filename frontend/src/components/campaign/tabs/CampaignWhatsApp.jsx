import React, { useState, useEffect } from 'react';
import './CampaignTabs.css';
import { useAuth } from '../../../context/AuthContext';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5050';

const CampaignWhatsApp = ({ campaignId, campaignSource }) => {
  const { authFetch, authFetchForm, isAdmin } = useAuth();
  const [isEnabled, setIsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pushing, setPushing] = useState(false);
  const [status, setStatus] = useState('');

  // Broadcast specific state
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastLink, setBroadcastLink] = useState('');
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [broadcasting, setBroadcasting] = useState(false);
  const [stats, setStats] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [templateName, setTemplateName] = useState('');
  const [estimate, setEstimate] = useState(null);

  useEffect(() => {
    if (campaignId) {
      authFetch(`${API}/api/campaigns/${campaignId}/stats`)
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d) setStats(d); })
        .catch(() => {});
    }
    const checkSettings = async () => {
      try {
        const response = await authFetch(`${API}/api/settings/whatsapp`);
        const data = await response.json();
        setIsEnabled(!!data.connected);
      } catch (error) {
        console.error('Error checking whatsapp settings:', error);
      } finally {
        setLoading(false);
      }
    };
    checkSettings();
    authFetch(`${API}/api/whatsapp/templates`).then(r => { if (r.ok) setTemplates(r.data || []); }).catch(() => {});
  }, []);

  // Cost preview whenever a template is chosen (WhatsApp bills per template message).
  useEffect(() => {
    if (!templateName) return undefined;
    let alive = true;
    const t = templates.find(x => x.name === templateName);
    authFetch(`${API}/api/whatsapp/estimate`, { method: 'POST', body: JSON.stringify({ category: (t?.category || 'marketing').toLowerCase(), campaignSource }) })
      .then(r => { if (alive) setEstimate(r.ok ? r.data : null); });
    return () => { alive = false; };
  }, [templateName, templates, campaignSource, authFetch]);

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setSelectedImage(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePushMessage = async () => {
    if (!isEnabled) {
      setStatus('Action failed: WhatsApp service is disabled in settings.');
      return;
    }

    setPushing(true);
    setStatus('');
    try {
      const response = await authFetch(`${API}/api/campaigns/send-whatsapp`, {
        method: 'POST',
        body: JSON.stringify({
          campaignId,
          message: 'Manual Triggered Message'
        })
      });
      const data = await response.json();
      if (response.ok) {
        setStatus('✅ ' + data.message);
      } else {
        setStatus('❌ ' + (data.message || 'Error occurred'));
      }
    } catch {
      setStatus('❌ Network error while triggering message.');
    } finally {
      setPushing(false);
    }
  };

  const handleBroadcast = async () => {
    if (!isEnabled) {
      setStatus('Broadcast failed: WhatsApp service is disabled.');
      return;
    }

    setBroadcasting(true);
    setStatus('Initiating broadcast...');

    const formData = new FormData();
    formData.append('text', broadcastText);
    if (templateName) {
      const t = templates.find(x => x.name === templateName);
      formData.append('templateName', templateName);
      formData.append('language', t?.language || 'en');
    }
    formData.append('link', broadcastLink);
    formData.append('campaignSource', campaignSource);
    if (selectedImage) {
      formData.append('image', selectedImage);
    }

    try {
      const response = await authFetchForm(`${API}/api/campaigns/whatsapp/broadcast`, {
        method: 'POST',
        body: formData
      });
      const data = await response.json();
      if (response.ok) {
        setStatus('🚀 ' + data.message);
        setBroadcastText('');
        setBroadcastLink('');
        setSelectedImage(null);
        setImagePreview(null);
      } else {
        setStatus('❌ ' + (data.message || 'Broadcast failed'));
      }
    } catch {
      setStatus('❌ Network error during broadcast.');
    } finally {
      setBroadcasting(false);
    }
  };

  if (loading) return <div className="p-4">Checking service status...</div>;

  return (
    <div className="campaign-tab-view animate-up">
      <div className="tab-header">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-3xl font-bold">WhatsApp Automation</h2>
            <p className="text-sm text-gray-400 mt-1">Direct engagement via WhatsApp Business API.</p>
          </div>
          <div className={`status-pill-premium ${isEnabled ? 'active' : 'disabled'}`}>
            <span className={`wa-status ${isEnabled ? '' : 'bg-red-500'}`}></span>
            {isEnabled ? 'Service Active' : 'Service Disabled'}
          </div>
        </div>
      </div>

      {!isEnabled && (
        <div className="alert-saas warning mb-8">
          <span className="icon">⚠️</span>
          <div className="alert-content">
            <p className="font-semibold">WhatsApp Service is Disabled</p>
            <p className="text-sm">Please go to <strong>Settings</strong> to enable and configure the WhatsApp Business API.</p>
          </div>
        </div>
      )}

      {isAdmin ? (
        <div className="flex flex-col gap-8">
          {/* Stats Overview */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="clean-surface stat-card-premium">
              <div className="stat-icon-box text-blue-500">📊</div>
              <span className="premium-label">Total Leads</span>
              <span className="premium-value">{stats ? stats.totalSent : '—'}</span>
            </div>
            <div className="clean-surface stat-card-premium">
              <div className="stat-icon-box text-green-500">✅</div>
              <span className="premium-label">Delivery Rate</span>
              <span className="premium-value">{stats ? `${stats.deliveryRate}%` : '—'}</span>
            </div>
            <div className="clean-surface stat-card-premium">
              <div className="stat-icon-box text-yellow-500">🎯</div>
              <span className="premium-label">Conversion</span>
              <span className="premium-value">{stats ? `${stats.conversionRate}%` : '—'}</span>
            </div>
            <div className="clean-surface stat-card-premium">
              <div className="stat-icon-box text-purple-500">📈</div>
              <span className="premium-label">Open Rate</span>
              <span className="premium-value">{stats ? stats.openRate : '—'}</span>
            </div>
          </div>

          {/* Main Campaign Builder */}
          <div className="clean-surface p-8">
            <div className="flex flex-col lg:flex-row gap-12">
              {/* Left: Input Controls */}
              <div className="flex-1 flex flex-col gap-8">
                <div className="section-title">
                  <h3 className="text-xl font-semibold mb-2">Broadcast Composer</h3>
                  <p className="text-sm text-gray-400">Design your message and reached your audience instantly.</p>
                </div>

                <div className="flex flex-col gap-6">
                  <div className="input-group-saas">
                    <label className="text-xs uppercase tracking-widest font-bold text-gray-500 mb-2 block">Message Body</label>
                    <div style={{ marginBottom: 12 }}>
                    <label className="block text-sm font-semibold mb-1">Approved template (required to message contacts who haven't replied in 24h)</label>
                    <select value={templateName} onChange={e => setTemplateName(e.target.value)} style={{ width: '100%', padding: 10, borderRadius: 8, background: 'transparent', color: 'inherit', border: '1px solid rgba(128,128,128,.35)' }}>
                      <option value="">No template (free text, 24h window only)</option>
                      {templates.map(t => <option key={t.id} value={t.name}>{t.name} ({t.language})</option>)}
                    </select>
                    {templateName && <p style={{ fontSize: 12, opacity: .7, marginTop: 4 }}>{templates.find(t => t.name === templateName)?.body}</p>}
                    {templateName && estimate && (
                      <p style={{ fontSize: 13, marginTop: 6 }}>
                        ≈ <strong>${estimate.total.toFixed(2)}</strong> for {estimate.messages} message{estimate.messages === 1 ? '' : 's'} ({estimate.category}, billed by Meta; approximate).
                        {estimate.invalidPhones > 0 && ` ${estimate.invalidPhones} leads have no valid phone and will be skipped.`}
                        {' '}Leads who replied STOP are excluded.
                      </p>
                    )}
                  </div>
                  <textarea
                      className="input-saas min-h-[160px] bg-black/20 border-white/5 hover:border-white/10 focus:border-primary transition-all p-4 rounded-xl resize-none"
                      placeholder="Type your message here... Use {name} for personalization."
                      value={broadcastText}
                      onChange={(e) => setBroadcastText(e.target.value)}
                      disabled={!isEnabled || broadcasting}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="input-group-saas">
                      <label className="text-xs uppercase tracking-widest font-bold text-gray-500 mb-2 block">CTA Link</label>
                      <input
                        type="text"
                        className="input-saas bg-black/20 border-white/5 p-3 rounded-lg w-full"
                        placeholder="https://yoursite.com"
                        value={broadcastLink}
                        onChange={(e) => setBroadcastLink(e.target.value)}
                        disabled={!isEnabled || broadcasting}
                      />
                    </div>
                    <div className="input-group-saas">
                      <label className="text-xs uppercase tracking-widest font-bold text-gray-500 mb-2 block">Target Segment</label>
                      <select className="input-saas bg-black/20 border-white/5 p-3 rounded-lg w-full text-gray-400">
                        <option>{campaignSource || 'All Leads'}</option>
                        <option>Active Leads</option>
                        <option>Cold Leads</option>
                      </select>
                    </div>
                  </div>

                  <div className="input-group-saas">
                    <label className="text-xs uppercase tracking-widest font-bold text-gray-500 mb-2 block">Media Asset (Optional)</label>
                    <div 
                      className="upload-zone-premium"
                      onClick={() => document.getElementById('wa-asset-upload').click()}
                    >
                      <input
                        type="file"
                        accept="image/*"
                        id="wa-asset-upload"
                        className="hidden"
                        onChange={handleImageChange}
                        disabled={!isEnabled || broadcasting}
                      />
                      <div className="flex flex-col items-center gap-2">
                        <span className="text-3xl">🖼️</span>
                        <p className="text-sm font-medium">{selectedImage ? selectedImage.name : 'Drop image here or click to upload'}</p>
                        <p className="text-xs text-gray-500">Supports PNG, JPG (Max 5MB)</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-4 mt-4">
                  <button
                    className={`btn-primary w-full py-4 text-lg font-bold rounded-xl shadow-lg shadow-primary/20 ${(!isEnabled || broadcasting || (!broadcastText && !templateName)) ? 'opacity-50 grayscale' : 'hover:scale-[1.02] active:scale-95'}`}
                    onClick={handleBroadcast}
                    disabled={!isEnabled || broadcasting || (!broadcastText && !templateName)}
                  >
                    {broadcasting ? '🚀 Broadcasting...' : `Launch Campaign to ${campaignSource || 'All'} Leads`}
                  </button>
                  {status && (
                    <div className="p-4 rounded-xl bg-primary/5 border border-primary/10 text-center text-sm animate-fade-in">
                      {status}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Realistic Preview */}
              <div className="flex-shrink-0 flex flex-col items-center gap-6">
                <span className="text-xs uppercase tracking-[0.2em] font-bold text-gray-500">Live Preview</span>
                <div className="phone-mockup">
                  <div className="phone-screen">
                    <div className="phone-header">
                      <div className="wa-avatar"></div>
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-white">Business Account</span>
                        <div className="flex items-center gap-1">
                          <span className="wa-status"></span>
                          <span className="text-[8px] text-[#8696a0]">Online</span>
                        </div>
                      </div>
                    </div>
                    <div className="phone-content">
                      <div className="wa-msg-bubble">
                        {imagePreview && (
                          <img src={imagePreview} alt="Broadcast asset" className="wa-msg-img" />
                        )}
                        <p className="wa-msg-text">{broadcastText || 'Your message will appear here...'}</p>
                        {broadcastLink && <p className="text-[10px] text-blue-400 mt-1 truncate underline">{broadcastLink}</p>}
                        <div className="flex justify-end mt-1">
                          <span className="text-[8px] text-[#8696a0]">10:42 PM ✓✓</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Triggers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="clean-surface p-6 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="bg-green-500/10 p-4 rounded-2xl text-2xl">📱</div>
                <div>
                  <h4 className="font-bold">Instant Support Trigger</h4>
                  <p className="text-xs text-gray-500">Test the auto-greeting flow</p>
                </div>
              </div>
              <button
                className="btn-secondary px-6 py-2 rounded-lg text-sm font-bold border-white/5"
                onClick={handlePushMessage}
                disabled={!isEnabled || pushing}
              >
                {pushing ? 'Testing...' : 'Send Test'}
              </button>
            </div>

            <div className="clean-surface p-6">
              <div className="flex items-center gap-4 mb-4">
                <div className="bg-primary/10 p-4 rounded-2xl text-2xl">📝</div>
                <h4 className="font-bold">Active Templates</h4>
              </div>
              <div className="bg-black/20 border border-white/5 rounded-xl p-4 cursor-pointer hover:border-primary/40 transition-all">
                <p className="text-xs text-gray-400 italic">"Hello {name}, thank you for showing interest in [Campaign Name]. How can we help you today?"</p>
                <div className="flex justify-between items-center mt-3">
                  <span className="text-[10px] text-green-500 font-bold uppercase tracking-wider">● Meta Approved</span>
                  <span className="text-[10px] text-gray-500">Used 1.2k times</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Employee View */
        <div className="clean-surface p-12 text-center flex flex-col items-center gap-4">
          <div className="text-5xl mb-2">💬</div>
          <h3 className="text-2xl font-bold">WhatsApp Agent View</h3>
          <p className="text-gray-400 max-w-md">
            As an agent, you can engage with leads individually from the main dashboard. 
            Bulk campaign broadcasting is managed by the administration team.
          </p>
          <div className="mt-4 px-6 py-3 bg-wa-green/10 border border-wa-green/20 rounded-2xl text-wa-green text-sm flex items-center gap-2">
            <span>💡</span>
            Go to <strong>Home → Lead Cards</strong> to start a conversation.
          </div>
        </div>
      )}
    </div>
  );

};

export default CampaignWhatsApp;
