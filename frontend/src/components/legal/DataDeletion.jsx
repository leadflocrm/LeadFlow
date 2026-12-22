import React from 'react';
import { Link } from 'react-router-dom';
import LegalPage from './LegalPage';
import { BRAND } from '../../config/brand';

const mail = (subject) => `mailto:${BRAND.supportEmail}?subject=${encodeURIComponent(subject)}`;

const DataDeletion = () => (
  <LegalPage
    title="Data Deletion Instructions"
    intro={<>
      This page explains how to delete data that {BRAND.name} holds about you, including data received through Facebook
      Login, Facebook and Instagram Lead Ads, and the WhatsApp Business Platform. Choose the section that fits you.
    </>}
  >
    <div className="legal-callout">
      <p>
        <strong>Quickest way:</strong> email{' '}
        <a href={mail('Data deletion request')}>{BRAND.supportEmail}</a> with the subject "Data deletion request". Tell us
        the email address or phone number your data is stored under and, if you know it, the business that collected it.
        We will confirm when your data has been deleted.
      </p>
    </div>

    <h2>1. You signed in to {BRAND.name} with Facebook</h2>
    <ol>
      <li>
        <strong>Remove the app from Facebook.</strong> On Facebook, go to Settings &amp; privacy → Settings → Apps and
        websites, find {BRAND.name} and select Remove. This stops {BRAND.name} from receiving any further information from
        your Facebook account.
      </li>
      <li>
        <strong>Delete your stored data.</strong> Removing the app on Facebook does not by itself delete what we already
        store. To delete your login identity (name, email, profile picture and Facebook user ID) and your User account:
        <ul>
          <li>if you are an employee in a company account, ask your company admin to remove you in Settings → Team. This deletes your User account and your login; or</li>
          <li>email <a href={mail('Data deletion request: Facebook Login')}>{BRAND.supportEmail}</a> from the email address on your account.</li>
        </ul>
      </li>
    </ol>

    <h2>2. Your business connected a Facebook Page, Lead Ads or WhatsApp</h2>
    <p>A company admin can do all of this from inside the app, at any time:</p>
    <ul>
      <li>
        <strong>Disconnect Facebook:</strong> Settings → Meta Connection → Disconnect. We unsubscribe your Page from lead
        notifications and immediately delete the stored Facebook user token, Page token and Page details. You can also remove
        the app on Facebook (Settings &amp; privacy → Settings → Business integrations) to revoke its access there.
      </li>
      <li>
        <strong>Delete leads:</strong> on the Leads page, select leads and choose Delete. To erase one lead completely,
        open the lead, go to its Privacy tab and choose Erase permanently (details below).
      </li>
      <li>
        <strong>Disconnect WhatsApp:</strong> Settings → WhatsApp → Disconnect. We immediately delete the stored access
        token, Phone Number ID, WhatsApp Business Account ID and synced message templates. To also revoke access on Meta's
        side, delete the System User token in Meta Business Settings.
      </li>
      <li>
        <strong>Delete your whole company account:</strong> email{' '}
        <a href={mail('Data deletion request: company account')}>{BRAND.supportEmail}</a> from the admin email address. We
        delete the account, its Users, leads, messages, campaigns and connection settings. Before asking, you can export your
        data from Settings → Data Export.
      </li>
    </ul>

    <h2>3. You are a lead or contact of a business that uses {BRAND.name}</h2>
    <p>
      If you filled in a Facebook or Instagram lead form, messaged a business on WhatsApp, or were otherwise added as a lead,
      that business controls your data. You can:
    </p>
    <ul>
      <li>ask the business directly to delete your data; they can erase it from {BRAND.name} at once; or</li>
      <li>
        email <a href={mail('Data deletion request: lead')}>{BRAND.supportEmail}</a> with the name of the business, and the
        email address or phone number you gave them. We will verify the request, pass it to the business, and make sure the
        data is erased.
      </li>
    </ul>
    <p>
      To only stop WhatsApp messages from a business, reply <strong>STOP</strong> to its WhatsApp message. To stop emails, use
      the unsubscribe link at the bottom of any campaign email.
    </p>

    <h2>What is deleted</h2>
    <p>When a lead is erased, {BRAND.name} permanently deletes:</p>
    <ul>
      <li>the lead record: name, email, phone, company, notes, custom form answers and source details, including the Meta lead ID and ad details;</li>
      <li>their WhatsApp, email and chat conversations, activity history, tasks and notifications;</li>
      <li>email open and click records, and any pending Lead Ads import for that lead.</li>
    </ul>

    <h2>What is kept</h2>
    <ul>
      <li>A one-way hash of the email address and phone number, on a suppression list, so the person is not imported or contacted again. It cannot be turned back into the original details.</li>
      <li>A record that consent was withdrawn, with no link to the person's identity.</li>
      <li>Anything the law requires us to keep, such as billing records for Customers.</li>
    </ul>

    <h2>Confirmation</h2>
    <p>
      When we have deleted your data, we will confirm by email and can give you a reference number for the request. If we
      cannot verify that a request comes from the person concerned, we will ask for more information before deleting
      anything.
    </p>
    <p>
      See our <Link to="/privacy-policy">Privacy Policy</Link> for how {BRAND.name} collects and uses data.
    </p>
  </LegalPage>
);

export default DataDeletion;
