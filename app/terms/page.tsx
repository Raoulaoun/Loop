import type { Metadata } from "next";
import { LegalPage } from "@/components/legal";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms" updated="5 December 2026">
      <h2>Members</h2>
      <ul>
        <li>Loop is free. You need a WhatsApp number to join, and one account per person.</li>
        <li>
          Each perk can be claimed once. Codes are personal, valid once, and expire on the date
          shown.
        </li>
        <li>
          Perks are offered by stores, which set the conditions shown on each perk. Loop isn&apos;t
          the seller.
        </li>
        <li>We can block accounts that abuse codes, referrals or stores.</li>
      </ul>

      <h2 id="partners">Partner stores</h2>
      <ul>
        <li>
          A lead is a member who claims your perk and agrees that you may contact them. You pay the
          price per lead for your category, once per member, from a prepaid balance.
        </li>
        <li>
          Charges stay pending for 7 days. You can flag a lead once within that time; accepted flags
          are refunded.
        </li>
        <li>
          Your perks pause when your balance can&apos;t cover one more lead, or when your monthly
          budget is reached. They go live again when you top up or the month starts.
        </li>
        <li>
          Top-up credit, bonus credit and founding credit expire 12 months after they were added,
          oldest first. Bonus and founding credit are spent last and aren&apos;t refundable as cash.
        </li>
        <li>
          Contact leads one to one, about your own offers, and stop when a member asks. Don&apos;t
          share or sell their details. No bulk messaging.
        </li>
        <li>
          Honour codes as shown on Loop. Loop reviews your page, photos and perks before they go
          live.
        </li>
        <li>We can pause or suspend stores that break these terms.</li>
      </ul>

      <h2>Earning partners</h2>
      <ul>
        <li>
          Your share, its duration and the payout minimum are set when we approve you and shown on
          your dashboard.
        </li>
        <li>
          Earnings are held 30 days after each month for refunds, and paid once they reach the
          minimum.
        </li>
        <li>Self-referrals, fake accounts and misleading promotion void earnings.</li>
      </ul>
    </LegalPage>
  );
}
