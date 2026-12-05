# Seed data

`npm run db:seed` rebuilds the sample data from the [Loop website canvas](https://claude.ai/artifact/NZxMh2m1mdhaANyXz1jFUp) so screens can be checked against their boards. The script is `prisma/seed.ts`.

## Safety

- **The seed wipes the whole database first.** It refuses to run if any user has a phone number outside the test prefix, so it cannot erase real data.
- **Every seeded phone number starts with `+999`**, a country code that is not assigned to any country. The canvas digits are kept after it: Maya K.'s `+961 71 482 913` becomes `+99996171482913`. `lib/whatsapp/test-numbers.ts` exports `isTestPhone()`, and the real WhatsApp provider must refuse to send to these numbers.
- **Dates are relative to the moment you run the seed.** The canvas's "today" (Dec 5) is the day you seed. Pending charges, the 7-day flag window and expired codes therefore stay correct whenever you re-seed.

## What is seeded

| Area       | Rows                                                                                                                                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Settings   | Packs $50→$50, $100→$110, $250→$290; founding credit 20 leads; partner 25% for 12 months; introducer 10% for 12 months; payout minimum $25; 30-day hold; 7-day pending; 12-month credit expiry; 3 live perks per store                                             |
| Categories | Cafés $0.50, Fashion and Beauty $1.50, Fitness $3, Electronics and home $5                                                                                                                                                                                         |
| Stores     | Lina's Closet (live), Atelier Nour (live), Bean Corner Café (paused, balance), Pulse Fitness Jounieh (live), Rosa Beauty Studio (in review), Sole Stories (live), Glow Corner (setting up), Kitchen Lab Delivery (suspended). Each has an owner user and a profile |
| Members    | Maya K., Jad H., Nour S., Karim A., Rita M., Elie F., with the canvas member numbers, areas, age bands, sources and consents                                                                                                                                       |
| Partners   | BEIRUTDEALS (creator, approved), Cedar Growth Agency (introducer, approved, code CEDARGROWTH), plus two applications: Hadi K. and Campus Saver                                                                                                                     |
| Claims     | 17 claims with fixed codes, 13 of them opted in, so 13 leads                                                                                                                                                                                                       |
| Disputes   | Elie F. at Lina's Closet (wrong number, accepted and refunded), Rita M. at Lina's Closet (no reply, open), Karim A. at Pulse Fitness (duplicate, open)                                                                                                             |
| Money      | Credit lines, confirmed top-ups, lead charges and one refund. Three top-ups waiting in admin payments: ST-RB2290, ST-BC1175, ST-PF6603                                                                                                                             |
| Review     | Waiting: Rosa's store and perk, Lina's "Free tote over $80" perk, Bean Corner's cover photo. Plus Lina's approved history                                                                                                                                          |
| Admin      | Raoul, on a test number                                                                                                                                                                                                                                            |

## Where the seed departs from the canvas

The canvas boards were drawn on their own, and several of their numbers contradict each other or the business rules. The seed follows the rules and keeps as much of the canvas as it can.

1. **Lina's Closet balance is $135.50, not $86.50.** The canvas history lists founding $30, top-up $100, bonus $10, one refund and one lead, but the $86.50 balance assumes about 35 other leads that the history doesn't show. The seed keeps the history lines and adds charges only for real seeded leads: Elie, Rita, Jad and Maya. Pending charges come to **$4.50, as on the canvas**. Bonus credit is $40, not $10, because bonus is spent last (rule 3) and the store always had cash.
2. **Other stores' balances don't match the canvas.** They come from top-up packs and the seeded leads. One exception: **Bean Corner Café** carries a labelled `ADJUSTMENT` of −$9.50 that stands in for 19 founding leads outside the sample data. That brings its balance to $0, which matches its BALANCE pause.
3. **Maya K. joined on Nov 18, not Nov 30.** The canvas says Jad H. (joined Nov 21) was referred by Maya, so Maya has to have joined first.
4. **Karim A.'s source is NONE with source code `HADIEATS`.** The canvas shows "@hadi.eats", but Hadi K. is still an applicant. Under rule 11, only an approved partner's code makes someone a partner member.
5. **Rosa Beauty Studio has no introducer.** The canvas shows BEIRUTDEALS, but that partner is a creator, and `introducerId` must point to a store introducer.
6. **Nour S.'s claim on "Free tote over $80" is not seeded.** On board M that perk is still in review, and a perk in review can't be claimed (rule 1). Nour's five claims are at other stores instead.
7. **Karim A.'s Lina's Closet lead from board D is not seeded.** Board N lists only Pulse Fitness for him. The Pulse Fitness flag (board J) is seeded.
8. **Elie's flag is decided.** Board J shows it as open, while board M says "1 accepted, 1 open". The seed follows board M: Elie's flag is accepted and Rita's is open.
9. **Figures that come from volume are not seeded:** for example 6,420 members, 42 leads this month and partner payouts. Partner earnings are computed by the milestone 9 job, not seeded.
10. **Photos point to the Loop logo as a placeholder.** Real photos are uploaded from the store panel and stored as described in the README ("Store photos").
