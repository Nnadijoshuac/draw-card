# Draw Card

A virtual card you load by borrowing against your stocks. Pay anywhere with Apple Pay, keep your shares.

Built for the [Vibed Hackathon](https://vibed.cards/hackathon) on the Vibed white-label Cards API. Work in progress.

## What came before this hackathon

`packages/core`, `packages/shared` and `apps/web` (the Draw web app: build tokens, fee-payer co-signing, simulate-then-send) were copied from [Draw](https://github.com/Nnadijoshuac) at commit `3daa4a5` (2 Dec 2026). Draw came 2nd of 604 at Solana's Stocklana hackathon. That code deposits xStocks into Kamino, borrows USDC and pays an address in one transaction.

What changed after the copy, so you can diff it: `packages/core/src/buildToken.ts` gained a `card_load` kind with `cardId` and `paymentId`, and `apps/web` gained the card routes under `app/api/card/`, the Vibed webhook, `lib/vibed.ts`, `lib/cards.ts`, `lib/walletAuth.ts`, and Vibed error messages in `lib/api.ts`. Everything in `packages/vibed` and `packages/card` was written during the hackathon.

Everything else is new and written for the Vibed Hackathon: the Vibed client, the card load flow and the app.
