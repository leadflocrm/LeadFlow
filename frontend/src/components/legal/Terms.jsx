import React from 'react';
import { Link } from 'react-router-dom';
import LegalPage from './LegalPage';
import { BRAND } from '../../config/brand';

const Terms = () => (
  <LegalPage
    title="Terms of Service"
    intro={<>
      These Terms of Service ("Terms") govern your use of {BRAND.name} (the "Service"), a lead management application
      provided by {BRAND.legalEntity} ("we", "us"). By creating an account or using the Service you agree to these Terms
      on behalf of yourself and the company you represent ("Customer").
    </>}
  >
    <h2>1. Accounts and licenses</h2>
    <ul>
      <li>A company account is created with a license key that we issue. Each license is tied to one company account.</li>
      <li>Your license sets the number of employee seats, enabled features, lead limits and term. Using the Service beyond those limits requires an upgrade.</li>
      <li>You are responsible for your users, for keeping login credentials secure, and for everything done under your account.</li>
      <li>If you sign in with Facebook or Google, you must also follow that provider's terms, and you remain responsible for access to that account.</li>
    </ul>

    <h2>2. Fees and payment</h2>
    <ul>
      <li>Fees are shown on the in-app subscription page and confirmed in your quote or invoice. Plan changes take effect once we approve them.</li>
      <li>Invoices are payable by the due date stated on them. We may suspend access to accounts with overdue amounts after giving notice.</li>
      <li>Fees exclude taxes, which you pay where applicable. Except where required by law, fees already paid are non-refundable.</li>
      <li>Charges from third parties, such as Meta's fees for WhatsApp conversations or your advertising spend, are billed to you by those parties and are not part of our fees.</li>
    </ul>

    <h2>3. Your data</h2>
    <ul>
      <li>You own the data you put into the Service, including your leads' contact details and messages ("Customer Data"). We process it only to provide the Service, as described in our <Link to="/privacy-policy">Privacy Policy</Link>.</li>
      <li>You are responsible for having a lawful basis and any required consent to collect, store and contact the people in your Customer Data, including by email, WhatsApp, SMS and phone.</li>
      <li>You must respond to requests from people who ask to access or delete their data. The Service lets you export and permanently erase a lead; see <Link to="/data-deletion">Data deletion</Link>.</li>
      <li>You can export your data from the app at any time. After your account ends we delete Customer Data within a reasonable period, unless the law requires us to keep it.</li>
    </ul>

    <h2>4. Meta, Facebook, Instagram and WhatsApp</h2>
    <p>When you connect Meta services to {BRAND.name}, you also agree to:</p>
    <ul>
      <li>
        follow the{' '}
        <a href="https://developers.facebook.com/terms/" target="_blank" rel="noreferrer">Meta Platform Terms</a>,{' '}
        <a href="https://www.facebook.com/legal/terms" target="_blank" rel="noreferrer">Facebook Terms of Service</a>, Meta's
        advertising policies and the{' '}
        <a href="https://www.facebook.com/legal/leadgenterms" target="_blank" rel="noreferrer">Lead Ads Terms</a>;
      </li>
      <li>
        follow the{' '}
        <a href="https://www.whatsapp.com/legal/business-policy/" target="_blank" rel="noreferrer">WhatsApp Business Messaging Policy</a>{' '}
        and the{' '}
        <a href="https://www.whatsapp.com/legal/business-terms/" target="_blank" rel="noreferrer">WhatsApp Business Terms of Service</a>;
      </li>
      <li>connect only Facebook Pages, ad accounts and WhatsApp Business Accounts that you own or are authorised to manage;</li>
      <li>show a privacy policy link on your lead forms, and use leads from Meta only for the purpose people agreed to when they submitted the form;</li>
      <li>message people on WhatsApp only after they have opted in, use approved templates where WhatsApp requires them, and honour opt-outs. {BRAND.name} blocks further WhatsApp messages to anyone who replies STOP;</li>
      <li>not sell, rent or share data received from Meta with anyone else, and not use it to build profiles for advertising.</li>
    </ul>
    <p>
      You can disconnect Facebook and WhatsApp at any time in Settings. Meta may change or withdraw its services, and features
      that depend on them may change as a result.
    </p>

    <h2>5. Acceptable use</h2>
    <p>You must not use the Service to:</p>
    <ul>
      <li>send spam or unsolicited bulk messages, or ignore unsubscribe and opt-out requests;</li>
      <li>break any law, including data-protection, anti-spam and telemarketing rules;</li>
      <li>violate the terms of connected platforms such as Meta, WhatsApp or your email provider;</li>
      <li>upload unlawful, misleading or harmful content, or data you have no right to use;</li>
      <li>attempt to access other customers' data, probe or disrupt the Service, or reverse-engineer it.</li>
    </ul>
    <p>We may suspend accounts that break these rules or put the Service, other customers or connected platforms at risk.</p>

    <h2>6. Third-party services</h2>
    <p>
      Some features connect to services we do not control (for example Meta, WhatsApp, Google Gemini, IndiaMART, Exotel and
      your email provider). Your use of them is governed by their own terms, and we are not responsible for their
      availability or behaviour.
    </p>

    <h2>7. AI features</h2>
    <p>
      AI-generated suggestions, lead scores and message drafts may be inaccurate. Review them before relying on them or
      sending them to anyone.
    </p>

    <h2>8. Availability and changes</h2>
    <p>
      We work to keep the Service available but do not guarantee uninterrupted operation. We may change or improve features.
      We will give reasonable notice of material changes to these Terms; continuing to use the Service afterwards means you
      accept them.
    </p>

    <h2>9. Disclaimer and limitation of liability</h2>
    <p>
      The Service is provided "as is" without warranties of any kind, to the extent permitted by law. Our total liability
      arising out of these Terms is limited to the fees you paid us in the 12 months before the claim. We are not liable for
      indirect or consequential losses, lost profits or lost data.
    </p>

    <h2>10. Termination</h2>
    <p>
      You may stop using the Service at any time and ask us to delete your account. We may end or suspend your access for a
      material breach of these Terms or when your license expires and is not renewed.
    </p>

    <h2>11. Governing law</h2>
    <p>These Terms are governed by the laws of {BRAND.jurisdiction}.</p>
  </LegalPage>
);

export default Terms;
