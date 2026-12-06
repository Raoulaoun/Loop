# WhatsApp templates in Bird

Loop sends WhatsApp through Bird (`lib/whatsapp/bird.ts`). Sign-in codes use Bird's ready-made `bird_otp` template from Bird's shared number, so nothing below is needed for sign-in. The ten templates here are sent from **Loop's own number** (`WHATSAPP_FROM`) and must each be created and approved in Bird first.

## How to create each one

In Bird: **WhatsApp → Templates → Create template**, for the WhatsApp account of Loop's connected number. For every template below:

1. **Name:** exactly as shown (for example `claim_code`). The app sends by this name.
2. **Category:** Utility. **Language:** English (`en`).
3. **Body:** paste the text. Keep the variables as **named** variables with exactly these names (`{{store}}`, not `{{1}}`).
4. **Samples:** Meta asks for a sample value for each variable; use the ones in the table.
5. No header, footer or buttons. Submit for review.

Meta usually reviews within minutes to a day. Until a template is approved, sends that use it fail and show on **/admin/activity** under "Failed WhatsApp sends". The app keeps working: members still see their claim codes on screen.

If Meta asks for a wording change, change it in Bird and in `lib/whatsapp/templates.ts` together, keeping the variable names. Words must come before the first variable and after the last one, and the app sends a dash for any empty value.

## The templates

### `claim_code`

To a member after a claim.

```text
Here is your Loop code for {{store}}: {{code}}. Perk: {{perk}}. Valid until {{date}}. Show this code when you pay.
```

| Variable | Sample value  |
| -------- | ------------- |
| `store`  | Lina's Closet |
| `code`   | LOOP-7KQ2     |
| `perk`   | 15% off       |
| `date`   | 20 Dec        |

### `store_new_lead`

To a store owner for each new lead (if they turned alerts on).

```text
New Loop lead: {{member}} claimed {{perk}}. Please follow your contact rules when you reach out.
```

| Variable | Sample value |
| -------- | ------------ |
| `member` | Maya K.      |
| `perk`   | 15% off      |

### `store_review_result`

To a store owner when admin reviews their store, perk or photo.

```text
Loop update: your {{item}} was {{result}}. Note from Loop: {{note}}. Open your store panel for details.
```

| Variable | Sample value    |
| -------- | --------------- |
| `item`   | store           |
| `result` | approved        |
| `note`   | Welcome to Loop |

### `store_low_balance`

To a store owner at 20% of the last top-up left.

```text
Heads up: {{store}} has ${{amount}} left on Loop. Top up to keep your perks live.
```

| Variable | Sample value  |
| -------- | ------------- |
| `store`  | Lina's Closet |
| `amount` | 4.50          |

### `store_paused`

To a store owner when their perks pause.

```text
Your Loop perks are paused: {{reason}}. Open your store panel to see what to do.
```

| Variable | Sample value                 |
| -------- | ---------------------------- |
| `reason` | your Loop credit has run out |

### `store_resumed`

To a store owner when their perks go live again.

```text
Good news: your Loop perks are live again, {{reason}}. Members can claim them now.
```

| Variable | Sample value                 |
| -------- | ---------------------------- |
| `reason` | your Loop credit has run out |

### `topup_confirmed`

To a store owner when admin confirms a payment.

```text
We received your payment of ${{paid}}. ${{credit}} of credit was added to {{store}}. Thank you.
```

| Variable | Sample value  |
| -------- | ------------- |
| `paid`   | 100           |
| `credit` | 110           |
| `store`  | Lina's Closet |

### `dispute_result`

To a store owner when admin decides a flagged lead.

```text
Your flag on the lead from {{member}} was {{result}}. See your leads page for details.
```

| Variable | Sample value |
| -------- | ------------ |
| `member` | Maya K.      |
| `result` | approved     |

### `partner_approved`

To a partner when admin approves them.

```text
Welcome to Loop partners. Your code is {{code}} and your link is {{link}}. Share it to start earning.
```

| Variable | Sample value                       |
| -------- | ---------------------------------- |
| `code`   | LOOP-7KQ2                          |
| `link`   | https://loop.example/r/BEIRUTDEALS |

### `partner_paid`

To a partner when admin marks a payout as paid.

```text
We paid you ${{amount}} for {{month}}. Thank you for growing Loop.
```

| Variable | Sample value  |
| -------- | ------------- |
| `amount` | 4.50          |
| `month`  | November 2026 |
