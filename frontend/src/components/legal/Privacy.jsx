import React from 'react';
import LegalPage from './LegalPage';
import { BRAND } from '../../config/brand';

const Privacy = () => (
  <LegalPage title="Privacy Policy">
    <p>
      This policy explains how {BRAND.legalEntity} ("we", "us") handles personal data in {BRAND.name}.
      It covers two kinds of data: information about our customers' users, and the lead and contact data
      our customers store in the Service.
    </p>

    <h2>1. Our role</h2>
    <ul>
      <li><strong>Account data</strong> (names, work emails, phone numbers and login details of the people who use {BRAND.name}): we decide how this is used.</li>
      <li><strong>Customer Data</strong> (the leads and contacts a company adds): the company is in charge of this data, and we process it on their instructions only. If you are a lead and want to exercise your rights, contact the company that contacted you; we will help them respond.</li>
    </ul>

    <h2>2. What we collect</h2>
    <ul>
      <li>Account details you give at signup: company name, your name, email, phone, website, business type and team size.</li>
      <li>Leads and activity: contact details, notes, messages, call records, campaign and sequence history.</li>
      <li>Credentials for integrations you connect (such as WhatsApp, Meta, SMTP, Exotel or IndiaMART). These are encrypted at rest.</li>
      <li>Usage and security data: IP address, browser information, an audit log of actions in your account.</li>
      <li>Email engagement: when you send email through {BRAND.name}, opens and link clicks are recorded so you can measure campaigns, and each message carries an unsubscribe link.</li>
    </ul>

    <h2>3. How we use it</h2>
    <ul>
      <li>To provide, secure and support the Service, and to manage licenses and billing.</li>
      <li>To send service messages such as password resets and important notices.</li>
      <li>To produce AI features (lead scoring, message drafts, suggestions) when they are enabled for your account.</li>
    </ul>
    <p>We do not sell personal data, and we do not use Customer Data to advertise to anyone.</p>

    <h2>4. Service providers</h2>
    <p>We share data only with providers that help us run the Service, and only what they need:</p>
    <ul>
      <li>Supabase: database and authentication.</li>
      <li>Our hosting providers: running the application and storing files you upload.</li>
      <li>Google (Gemini API): processing text for AI features, when enabled.</li>
      <li>Integrations you choose to connect, such as Meta (Facebook/Instagram lead forms), WhatsApp, Exotel, IndiaMART and your own email provider.</li>
    </ul>

    <h2>5. Cookies and local storage</h2>
    <p>
      We use strictly necessary cookies to keep you signed in and to complete sign-in with Google or
      Facebook, and local storage for preferences such as theme. We do not use advertising cookies.
    </p>

    <h2>6. Retention</h2>
    <p>
      We keep data while your account is active. Company admins can export or erase an individual lead's
      data from the app at any time; erased contacts are added to a suppression list (stored as a one-way
      hash) so they are not re-imported or contacted again. After an account ends, we delete its data
      within a reasonable period unless the law requires us to keep it.
    </p>

    <h2>7. Security</h2>
    <p>
      Data is sent over HTTPS, integration credentials are encrypted with AES-256-GCM, access is limited by
      role, and account actions are recorded in an audit log. Two-factor authentication is available.
    </p>

    <h2>8. Your rights</h2>
    <p>
      Depending on where you live, you may have the right to access, correct, delete or export your
      personal data, or to object to or restrict how it is used. Email{' '}
      <a href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a> and we will respond within the time
      the law requires.
    </p>

    <h2>9. Changes</h2>
    <p>We will post any changes on this page and update the date above. Significant changes will be notified in the app or by email.</p>
  </LegalPage>
);

export default Privacy;
