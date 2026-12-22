import React from 'react';
import ManualChannel from './ManualChannel';

// SMS from the person's own phone (no SMS gateway): same lead-by-lead queue as WhatsApp.
const CampaignSms = ({ campaign, team, onCampaignChange }) => (
  <div className="cw-pane">
    <div className="cw-note">
      <span>ℹ</span>
      <span>Works best on a phone: open this page on your mobile and each lead opens in your Messages app with the text filled in. Normal SMS charges from your mobile plan apply.</span>
    </div>
    <ManualChannel campaign={campaign} team={team} channel="sms" onCampaignChange={onCampaignChange} />
  </div>
);

export default CampaignSms;
