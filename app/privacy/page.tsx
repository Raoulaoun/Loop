import type { Metadata } from "next";
import { LegalPage } from "@/components/legal";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="5 December 2026">
      <h2>Who we are</h2>
      <p>
        Loop is a free discount membership in Lebanon. This policy explains what we collect, why,
        and what you can ask us to do with it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Your name and WhatsApp number, checked with a one-time code.</li>
        <li>Optional details you add: area and age band.</li>
        <li>The perks you claim, the codes you get, and whether you used them.</li>
        <li>
          The invite or partner code you joined with, and a random device identifier to stop people
          referring themselves.
        </li>
        <li>Each consent you give, with the exact words you agreed to and when.</li>
        <li>WhatsApp messages we send you and whether they were delivered.</li>
      </ul>

      <h2>Who sees it</h2>
      <ul>
        <li>
          <strong>Stores</strong> see your name and WhatsApp number only if you tick &ldquo;Let the
          store contact me&rdquo; when you claim one of their perks. They see codes you show them
          when you use one.
        </li>
        <li>
          <strong>Partners</strong> who invited you see totals only, never your details.
        </li>
        <li>
          <strong>Loop staff</strong> see what they need to run the service. Every admin action is
          logged.
        </li>
      </ul>
      <p>We don&apos;t sell your data. We don&apos;t send bulk messages on behalf of stores.</p>

      <h2>Your choices</h2>
      <ul>
        <li>
          Stop a store contacting you from My Loop. It leaves that store&apos;s lead list from then
          on.
        </li>
        <li>Turn WhatsApp perk alerts on or off from My Loop.</li>
        <li>Ask for a copy of your data: we send it as a file.</li>
        <li>
          Ask us to delete your account: we end your sessions, withdraw your consents and remove
          your name and number. We keep anonymous records of past claims and charges for accounting.
        </li>
      </ul>
      <p>For a copy or a deletion, message Loop on WhatsApp from the number you joined with.</p>

      <h2>How long we keep it</h2>
      <p>
        Account details stay while you&apos;re a member. Sign-in codes are deleted after 7 days.
        Accounting records are kept as the law requires.
      </p>
    </LegalPage>
  );
}
