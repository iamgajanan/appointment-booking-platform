import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy policy — Appointly",
  description: "What Appointly collects, why, who handles it, and how to have it removed.",
};

// Keep this in step with the code: a new service or a new kind of data must be described here first.
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro="Appointly is a booking service. Businesses use it to take appointments, and their customers use it to book them. This page explains what we collect and what happens to it."
    >
      <h2>If you book an appointment</h2>
      <p>We collect your name, your phone number, your email address if you give one, and the business, service and time you chose. The service you book can say something about you, such as a visit to a clinic, so please don&apos;t add details the form doesn&apos;t ask for. If you book on WhatsApp, we also keep the reason you give for your visit, so the business can prepare. We remember which numbers have messaged each business on WhatsApp, and which have asked us to stop.</p>
      <p>This information goes to the business you book with. That business decides how it uses it, and its own privacy practices apply too.</p>

      <h2>If you have a business account</h2>
      <p>We collect your name, your email address, your password (stored in a form nobody can read back), and the business details, services, opening hours and appointments you enter.</p>

      <h2>If you ask us about Appointly</h2>
      <p>When you fill in the form on our website, we collect your name, phone number, email address, city, business name and type, and the plan you are interested in. We use them only to contact you about Appointly and to set up your account.</p>

      <h2>What we use it for</h2>
      <ul>
        <li>Taking, showing, changing and cancelling appointments</li>
        <li>Sending confirmations, changes and reminders by email, on WhatsApp if you have messaged the business there, and by text message if you gave a phone number. Reply STOP on WhatsApp to end them</li>
        <li>Signing you in and keeping accounts separate</li>
        <li>Finding faults and stopping misuse</li>
      </ul>
      <p>We don&apos;t sell your information, show adverts, or use advertising or analytics trackers.</p>

      <h2>Cookies</h2>
      <p>We use cookies only to keep business owners signed in. Customers can book without them.</p>

      <h2>Who handles it for us</h2>
      <ul>
        <li><strong>Supabase</strong> stores accounts and appointments, on servers in Mumbai, India</li>
        <li><strong>Vercel</strong> runs the website, and may process requests in the United States and other countries.</li>
        <li><strong>Resend</strong> delivers our emails, so it handles your email address and the appointment details in the message</li>
        <li><strong>WhatsApp and OpenAI</strong> handle your messages when you book through a business&apos;s WhatsApp assistant, including the reason you give for your visit. If the business uses WhatsApp, it also carries your confirmations, changes and reminders, even when you booked on the website</li>
        <li><strong>SMS Gateway</strong> and our mobile operator deliver reminder text messages, so they handle your phone number, your name, and the business and time in the message</li>
        <li><strong>Sentry</strong> receives error reports in the United States. We remove names, contact details and form contents before sending them</li>
      </ul>
      <p>These services also keep technical logs, which can include your internet (IP) address. To stop misuse, we count requests from each address, using only a scrambled version of it over periods of up to an hour.</p>

      <h2>How long we keep it</h2>
      <p>We keep appointments and account details until the business deletes them or someone asks us to. Nothing is deleted automatically at the moment. Copies in backups can last a little longer.</p>

      <h2>Your choices</h2>
      <p>You can ask to see, correct or delete your information. For an appointment, it is usually quickest to ask the business. You can also email us at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>, and we may ask you to confirm who you are. Depending on where you live, you may also have the right to complain to a data protection authority.</p>

      <h2>Keeping it safe</h2>
      <p>Connections are encrypted, and each business can see only its own appointments. The link in your booking email lets anyone who has it change that appointment, so don&apos;t share it. No service can promise perfect security. If something goes wrong that affects you, we will tell you as the law requires.</p>

      <h2>Children</h2>
      <p>Business accounts are for adults. A parent or guardian should make bookings for a child.</p>

      <h2>Changes and contact</h2>
      <p>If we change this policy, we will update the date at the top. Questions or complaints: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
    </LegalPage>
  );
}
