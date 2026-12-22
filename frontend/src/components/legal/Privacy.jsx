import React from 'react';
import { Link } from 'react-router-dom';
import LegalPage from './LegalPage';
import { BRAND } from '../../config/brand';

const SECTIONS = [
  ['role', 'Who we are and our role'],
  ['collect', 'Information we collect'],
  ['facebook-login', 'Facebook Login'],
  ['lead-ads', 'Facebook Pages, Lead Ads and Ads'],
  ['whatsapp', 'WhatsApp Business Platform'],
  ['use', 'How we use information'],
  ['sharing', 'Sharing and service providers'],
  ['consent', 'Consent and opt-outs'],
  ['retention', 'Retention'],
  ['deletion', 'Deletion'],
  ['security', 'Security'],
  ['rights', 'Your rights'],
  ['transfers', 'International processing'],
  ['children', 'Children'],
  ['changes', 'Changes to this policy'],
];

const Privacy = () => (
  <LegalPage
    title="Privacy Policy"
    intro={<>
      {BRAND.name} is a lead management (CRM) application that businesses use to collect, organise and follow up
      with sales leads. This policy explains what personal information {BRAND.name} collects, including information
      received from Meta (Facebook, Instagram and WhatsApp), how it is used, stored and shared, and how to have it deleted.
    </>}
  >
    <nav className="legal-toc" aria-label="Contents">
      <ol>{SECTIONS.map(([id, label]) => <li key={id}><a href={`#${id}`}>{label}</a></li>)}</ol>
    </nav>

    <h2 id="role">1. Who we are and our role</h2>
    <p>
      {BRAND.name} is operated by {BRAND.legalEntity} ("we", "us"). Our customers are businesses ("Customers") that
      create a company account and invite their staff ("Users"). Two kinds of personal information are involved:
    </p>
    <ul>
      <li>
        <strong>Account information</strong> about Users: name, work email, phone number and login details. We decide
        how this is used.
      </li>
      <li>
        <strong>Customer Data</strong>: the leads and contacts a Customer stores in {BRAND.name}, including leads received
        from Facebook and Instagram Lead Ads and contacts who message the Customer on WhatsApp. The Customer decides why
        and how this data is used; we process it on the Customer's behalf and only to provide the service. If you are a
        lead and want to access or delete your data, you can contact the business that collected it, or contact us and we
        will help (see <Link to="/data-deletion">Data deletion</Link>).
      </li>
    </ul>

    <h2 id="collect">2. Information we collect</h2>
    <ul>
      <li><strong>Signup details:</strong> company name, admin name, email, phone, website, business type and team size.</li>
      <li><strong>Lead details:</strong> name, email, phone, company, source, status, notes, custom form answers, tasks, call records and campaign history.</li>
      <li><strong>Messages:</strong> email, WhatsApp and in-app chat messages exchanged with leads, and their delivery status.</li>
      <li><strong>Email engagement:</strong> opens and link clicks on email sent through {BRAND.name}. Every campaign email carries an unsubscribe link.</li>
      <li><strong>Integration credentials:</strong> access tokens and IDs for services a Customer connects (Meta, WhatsApp, SMTP email, Exotel, IndiaMART). These are encrypted before they are stored.</li>
      <li><strong>Usage and security data:</strong> IP address, browser information and an audit log of actions taken in the account.</li>
      <li><strong>Cookies and local storage:</strong> only what is needed to keep you signed in and to remember preferences such as theme. We do not use advertising or tracking cookies.</li>
    </ul>

    <h2 id="facebook-login">3. Facebook Login</h2>
    <p>
      Users can sign in to {BRAND.name} with Facebook. Sign-in is handled by our authentication provider, Supabase,
      using the basic <code>public_profile</code> and <code>email</code> permissions. Facebook shares your name, email
      address, profile picture and a Facebook user ID, which Supabase stores as your login identity.
    </p>
    <ul>
      <li>It is used only to sign you in. Access to a company workspace still requires a User account that the company has created for you.</li>
      <li>We do not post to Facebook, read your friends list, or access your personal timeline or messages.</li>
      <li>You can remove {BRAND.name} from your Facebook account at any time in Facebook Settings &amp; privacy → Settings → Apps and websites. To also delete the stored identity, follow the steps on our <Link to="/data-deletion">Data deletion</Link> page.</li>
    </ul>

    <h2 id="lead-ads">4. Facebook Pages, Lead Ads and Ads</h2>
    <p>
      A company admin can connect the company's Facebook account (Settings → Meta Connection) so that leads from
      Facebook and Instagram Lead Ads arrive in {BRAND.name} automatically, and so ads can be created and measured from
      the app. We request these permissions, and use each only for the purpose shown:
    </p>
    <div className="legal-table-wrap">
      <table className="legal-table">
        <thead><tr><th>Permission</th><th>What we use it for</th></tr></thead>
        <tbody>
          <tr><td><code>pages_show_list</code></td><td>List the Pages you manage so you can choose which one to connect.</td></tr>
          <tr><td><code>pages_manage_metadata</code></td><td>Subscribe the chosen Page to lead notifications (webhooks), and unsubscribe it when you disconnect.</td></tr>
          <tr><td><code>pages_read_engagement</code></td><td>Read basic Page details, such as its name, needed to connect it.</td></tr>
          <tr><td><code>leads_retrieval</code></td><td>Retrieve the answers people submit in your lead forms and list your lead forms.</td></tr>
          <tr><td><code>pages_manage_ads</code></td><td>Create lead forms and ads for your Page when you use the Ads Manager.</td></tr>
          <tr><td><code>ads_management</code></td><td>Create, pause and edit campaigns, ad sets and ads in your ad account when you ask the app to.</td></tr>
          <tr><td><code>ads_read</code></td><td>Show ad performance (spend, results, cost per lead) and link leads to the ad that produced them.</td></tr>
          <tr><td><code>business_management</code></td><td>Find the ad accounts and Pages your business owns, so you can choose which to use.</td></tr>
        </tbody>
      </table>
    </div>
    <p>From Meta we receive and store:</p>
    <ul>
      <li><strong>Lead form submissions:</strong> the fields the person filled in (typically name, email, phone and any custom questions), the time submitted, and the form, ad, ad set and campaign the lead came from. Each lead becomes a record in the Customer's {BRAND.name} account.</li>
      <li><strong>Page and ad account details:</strong> the connected Page's ID and name, lead form names, ad account ID and currency, and campaign performance figures.</li>
      <li><strong>Access tokens:</strong> a user token and a Page token, encrypted with AES-256-GCM.</li>
    </ul>
    <p>
      Lead notifications from Meta are accepted only when their signature verifies. When an admin disconnects (Settings →
      Meta Connection → Disconnect), we unsubscribe the Page from lead notifications and delete the stored tokens and Page
      details straight away. Leads already received stay in the account until the Customer deletes them.
    </p>

    <h2 id="whatsapp">5. WhatsApp Business Platform</h2>
    <p>
      Customers can connect their own WhatsApp Business Account through the WhatsApp Business Platform (Cloud API) by
      entering their access token, Phone Number ID and WhatsApp Business Account ID (Settings → WhatsApp). The token is
      encrypted before it is stored. With this connection, {BRAND.name}:
    </p>
    <ul>
      <li>sends template and text messages that the Customer's Users write or schedule, to leads' WhatsApp numbers;</li>
      <li>receives incoming messages and delivery or read receipts through a signed webhook, and stores the sender's phone number, the message text and its status, so the conversation shows in the app's Chat;</li>
      <li>records non-text messages (images, documents, voice notes) only as a label such as "[image message]". We do not download or store their media;</li>
      <li>syncs the names, languages, categories and text of the Customer's approved message templates.</li>
    </ul>
    <p>
      If a contact who is not yet a lead messages the Customer, a new lead is created with their phone number. Without the
      WhatsApp Business Platform, Users can instead open WhatsApp themselves through a <code>wa.me</code> link; those
      messages are sent from the User's own WhatsApp app and are not received or stored by {BRAND.name}.
    </p>
    <p>
      An admin can disconnect at any time (Settings → WhatsApp → Disconnect). This deletes the stored token, IDs and synced
      templates straight away. Conversations already received stay until the Customer deletes the leads.
    </p>

    <h2 id="use">6. How we use information</h2>
    <ul>
      <li>To provide the service: storing and showing leads, assigning them to Users, sending the messages Users ask for, and reporting results.</li>
      <li>To keep the service secure, prevent abuse, and keep an audit log of actions.</li>
      <li>To send service messages such as password resets, lead alerts and important notices.</li>
      <li>To provide AI features (lead scoring, message drafts, suggestions) when they are used in an account.</li>
      <li>To manage licenses and billing, and to provide support when you ask for it.</li>
    </ul>
    <div className="legal-callout">
      <p>
        <strong>We do not sell personal information.</strong> We do not use data received from Meta, or any Customer Data,
        to build advertising profiles, to advertise to anyone, or for any purpose other than providing {BRAND.name} to the
        Customer it belongs to. We do not share it with data brokers. Each Customer's data is kept separate and is never
        shown to other Customers.
      </p>
    </div>

    <h2 id="sharing">7. Sharing and service providers</h2>
    <p>We share information only with the providers that run the service for us, and only what they need:</p>
    <ul>
      <li><strong>Supabase</strong>: database and authentication (including Facebook and Google sign-in).</li>
      <li><strong>Render</strong>: hosting for our application server, including files Users upload, such as images attached to WhatsApp broadcasts.</li>
      <li><strong>Vercel</strong>: hosting for the web app you load in your browser.</li>
      <li><strong>Google (Gemini API)</strong>: processes the lead details and message text needed for an AI feature, only when that feature is used.</li>
      <li><strong>Meta</strong>: receives the requests needed to retrieve leads, manage ads and send WhatsApp messages for a Customer that has connected these services.</li>
      <li><strong>Integrations a Customer chooses to connect</strong>, such as the Customer's own email (SMTP) provider, Exotel for calls, and IndiaMART for leads.</li>
    </ul>
    <p>
      We may also disclose information if the law requires it, to protect the rights and safety of our users or the
      public, or as part of a merger or sale of the business, in which case this policy continues to apply.
    </p>

    <h2 id="consent">8. Consent and opt-outs</h2>
    <ul>
      <li>Customers are responsible for having a lawful basis, and any consent required, to collect their leads' data and to contact them by email, WhatsApp, SMS or phone, including the consent wording on their Meta lead forms.</li>
      <li>{BRAND.name} records consent and opt-out events for each lead.</li>
      <li>A lead who replies STOP, UNSUBSCRIBE, OPT OUT or CANCEL on WhatsApp is marked as opted out, and further WhatsApp messages to them are blocked.</li>
      <li>Email recipients can unsubscribe through the link in every campaign email.</li>
    </ul>

    <h2 id="retention">9. Retention</h2>
    <ul>
      <li>Account information and Customer Data are kept while the Customer's account is active, until the Customer deletes them, or until we act on a deletion request.</li>
      <li>Meta and WhatsApp access tokens are kept only while the connection is active and are deleted when the Customer disconnects.</li>
      <li>When a lead is erased, a one-way hash of their email and phone number is kept on a suppression list so they are not imported or contacted again. The record that they withdrew consent is kept without any link to their identity.</li>
      <li>When a Customer's account ends, we delete its data within a reasonable period, unless the law requires us to keep it.</li>
    </ul>

    <h2 id="deletion">10. Deletion</h2>
    <p>
      You can ask us to delete your data at any time. Our <Link to="/data-deletion">Data deletion</Link> page explains how,
      for Users who signed in with Facebook, for businesses that connected Facebook or WhatsApp, and for people whose
      details a business stored in {BRAND.name}.
    </p>

    <h2 id="security">11. Security</h2>
    <p>
      Data is sent over HTTPS. Integration credentials are encrypted with AES-256-GCM. Each Customer's data is isolated, and
      access inside an account is limited by role: employees see only the leads they are allowed to. Account actions are
      recorded in an audit log, and two-factor authentication is available. No system is perfectly secure, but we will
      notify affected Customers of a breach as the law requires.
    </p>

    <h2 id="rights">12. Your rights</h2>
    <p>
      Depending on where you live, you may have the right to access, correct, delete or export your personal information, to
      withdraw consent, or to object to or restrict how it is used. Email{' '}
      <a href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>. If your data was collected by one of our Customers,
      we will pass your request to them and help them respond.
    </p>

    <h2 id="transfers">13. International processing</h2>
    <p>
      Our service providers may process information in countries other than the one you live in. Where the law requires,
      we rely on appropriate safeguards for these transfers.
    </p>

    <h2 id="children">14. Children</h2>
    <p>
      {BRAND.name} is a business tool and is not directed at children. We do not knowingly collect information from
      children. If you believe a child's information has been stored, contact us and we will delete it.
    </p>

    <h2 id="changes">15. Changes to this policy</h2>
    <p>
      We will post changes on this page and update the date at the top. Significant changes will be announced in the app or
      by email.
    </p>
  </LegalPage>
);

export default Privacy;
