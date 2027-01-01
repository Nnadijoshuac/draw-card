<a id="top"></a>

<h1 align="center">Draw Card</h1>

<p align="center">
  <strong>A virtual card you load from your stocks.</strong><br>
  Borrow dollars against tokenized shares, load them onto a Vibed virtual card, and keep the shares.
</p>

<p align="center">
  <a href="#5-run-it-locally">Run it locally</a>
  &nbsp; · &nbsp;
  <a href="#6-what-works-today">What works today</a>
  &nbsp; · &nbsp;
  <a href="https://vibed.cards/hackathon">Vibed Hackathon ↗</a>
</p>

<p align="center">
  <sub>SOLANA &nbsp; / &nbsp; VIBED CARDS API &nbsp; / &nbsp; KAMINO LEND &nbsp; / &nbsp; TOKEN-2022 xSTOCKS &nbsp; / &nbsp; NEXT.JS</sub>
</p>

---

A card load is **one Solana transaction**. It locks the shares in Kamino, borrows USDC against them and pays the
address Vibed gave for this load. All three land together or none of them do.

| A $25 card load | Instructions | Size | Compute units |
| :--- | :---: | :---: | :---: |
| Lock 0.531719 NVDAx, borrow $25.75, pay Vibed's address | 18 | 1,078 / 1,232 bytes | 374,139 |

<p align="center"><sub>Recorded 28 Dec 2026 on a forked Solana mainnet (Surfpool) against Kamino's real xStocks market.
Signature in <a href="#6-what-works-today">What works today</a>.</sub></p>

> **Your shares are the credit check.**
>
> A card needs money on it. Most people who hold stocks have to sell them to get that money, and selling ends their
> part in whatever the stock does next. Draw Card lends against the shares instead, so the card gets dollars and the
> shares stay in your name.

| What has been observed | Where the boundary is |
| :--- | :--- |
| Issuing a Vibed virtual card, loading it and spending from it in Vibed's sandbox | The sandbox gives no real deposit address, so the on-chain leg there is paid to a stand-in address. |
| The full load (lock, borrow, pay) in one transaction on a mainnet fork, with the exact USDC amount arriving | Fork only. No real Vibed deposit address has been paid yet. |
| The same load through the app's HTTP routes, with the card balance updating from Vibed | A double submit is refused with a 409; a stranger loading someone else's card gets a 404. |
| Paying the loan back and taking every share back out, ending at $0.00 owed | Repay and withdraw are proven on the fork only. |

---

<details>
<summary><strong>Contents</strong></summary>

1. [The gap](#1-the-gap): why a card funded from stocks doesn't exist yet
2. [How a load works](#2-how-a-load-works): from "load $25" to a balance on the card
3. [The risk](#3-the-risk): what can go wrong, in numbers
4. [What was built here](#4-what-was-built-here): and what came before the hackathon
5. [Run it locally](#5-run-it-locally)
6. [What works today](#6-what-works-today): evidence, and what is still open

</details>

## 1. The gap

You own $300 of Nvidia. You need $25 on a card today.

Your options are to sell some shares (and lose whatever they do next), or to borrow from someone who checks your credit
first. Tokenized stocks on Solana (xStocks) can already be used as collateral on Kamino, and Vibed already turns a
Solana USDC payment into a loaded virtual card. Nothing joined the two, so the person with $300 of shares still sells.

## 2. How a load works

```text
 You: "load $25"
   │
   ▼
 Draw Card server ── POST /payments ──► Vibed: "pay 25.75 USDC to <address> for card pp_…"
   │
   │  check the payment: Solana, USDC, this card, this amount, still waiting, not expired,
   │  a real address, and a price that is at least the load and in whole cents
   ▼
 One transaction, signed by you and Draw's fee payer:
   1. deposit NVDAx into Kamino
   2. refresh the position
   3. borrow 25.75 USDC (never more than 35% of the shares' value)
   4. pay 25.75 USDC to Vibed's address
   │
   ▼
 Vibed sees the payment ── payment.completed webhook ──► card balance $25
```

- **The server re-checks every payment before it builds anything.** If Vibed's answer isn't exactly the load you asked
  for, nothing is borrowed (`packages/card/src/check.ts`, with tests).
- **The fee payer only co-signs transactions the server built.** A tampered transaction is refused at submit.
- **The webhook is verified** with Vibed's signing secret before the card's state changes.
- **One load per payment.** A second submit for the same load gets a 409, so a double tap can't borrow twice.

## 3. The risk

A card load is a loan against your shares. Kamino sells some of the collateral when a loan reaches 65% of the shares'
value. Draw Card lends at most 35%, so the shares can fall about 46% before any are sold (before interest). Borrow 20%
and that becomes a 69% fall.

This is a real risk, not a footnote. Nvidia fell 50% between 6 October and 15 December 2026: a maximum loan taken at
the top would have been partly sold. The app shows the price where selling starts before every load.

Other boundaries:
- xStocks aren't offered to US persons.
- Vibed charges its own price on each load (the $25 load above cost 25.75 USDC). The app shows the full amount before
  you confirm.
- Interest on the loan goes to Kamino's lenders and changes with their rates.

## 4. What was built here

**Before the hackathon.** `packages/core`, `packages/shared` and the base of `apps/web` come from
[Draw](https://draw-fin.vercel.app) at commit `3daa4a5` (2 Dec 2026). That code deposits xStocks into Kamino, borrows
USDC and pays a Solana address in one transaction.

**During the hackathon (from 28 Dec 2026).**
- `packages/vibed`: the Vibed Cards API client and webhook verification.
- `packages/card`: opening a load, checking Vibed's payment, building the load transaction.
- `apps/web/app/api/card/*`: issue a card, load it, reveal it, wallet add codes, freeze, transactions.
- `apps/web/app/api/webhooks/vibed`: card and payment events.
- `packages/core/src/buildToken.ts`: a `card_load` kind tied to the card and payment IDs.
- The card screens: Home (money) and Card (the card, with four metal finishes you can draw on).
- `packages/scripts`: fork setup, the card load e2e and the HTTP e2e.

## 5. Run it locally

You need Node 20+, pnpm, a Helius key, a Vibed test key (`vbd_test_…`) and WSL or macOS for the fork.

```bash
pnpm install
cp .env.example .env.local                      # fill in Vibed + Helius
pnpm --filter @draw-card/scripts keygen         # fork fee payer; never prints the secret
pnpm --filter @draw-card/scripts chain          # start the mainnet fork
pnpm --filter @draw-card/scripts reset          # fund a test holder with NVDAx
pnpm --filter @draw-card/scripts refresh -- --watch   # keep fork prices fresh (Kamino rejects prices older than 180 s)
pnpm --filter @draw-card/scripts e2e:card       # one card load, prints the signature
pnpm --filter @draw-card/scripts e2e:http       # the same through the app's routes
pnpm --filter @draw-card/web dev
```

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `PriceTooOld` from Kamino | Fork oracles went stale | Run `reset` again, keep `refresh --watch` running |
| `InvalidProgramForExecution`, no logs | surfpool older than Kamino's current program (1.0.0 failed on 1 Jan 2027; 1.12.0 works) | Install the latest surfpool release, then `reset` |
| `no_address` on a load | Vibed sandbox has no real deposit address | Expected in sandbox; the fork e2e pays a stand-in address |
| First load fails with `UserSetupRequiredError` | Old build | Fixed on 28 Dec: the load now creates the user's Kamino accounts |

## 6. What works today

**Observed**
- Fork card load, 28 Dec 2026: 18 instructions, 1,078 bytes, 374,139 CU. Signature
  `4DHU9JHcE2Bis8d9TyDQjXngreDeapL1HCHGsMuwkU742iReZrdJpRFMMSc9T9XXsEGEtP6B5mRq5d7C4K43Zot4`. The payee received
  25.750000 USDC exactly.
- HTTP e2e on the fork: $15 load ($15.45 borrowed), signature
  `CFdFWhGP2ghgUKNvipGas6NQJ7S7UrWqit4ngvxSBLBaV2w3SY9DzoWHuD1fZ7EJJu522ESVxL26L84wAnFvuPr`, card balance $15.
- Repay $15.45 and withdraw every share on the fork, ending at $0.00 owed.
- Vibed sandbox: card issued, $25 loaded, a $12.50 purchase, balance $12.50.
- In the browser: email sign-in, one wallet signature, card issued, $25 loaded from fork shares, balance shown.

**Built, not yet observed**
- A load paid to a real Vibed deposit address on mainnet. It needs a live Vibed key and a small amount of real money.

**Deliberately absent**
- Loads above small limits. This is new code moving real money, so caps come first.
- Any collateral other than NVDAx.

<p align="center"><sub>Built for the <a href="https://vibed.cards/hackathon">Vibed Hackathon</a> · <a href="#top">back to top</a></sub></p>
