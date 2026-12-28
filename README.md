# Draw Card

A virtual card you load by borrowing against your stocks. Pay anywhere with Apple Pay, keep your shares.

Built for the [Vibed Hackathon](https://vibed.cards/hackathon) on the Vibed white-label Cards API. Work in progress.

## What came before this hackathon

`packages/core`, `packages/shared` and `apps/web` (the Draw web app: build tokens, fee-payer co-signing, simulate-then-send) are copied unchanged from [Draw](https://github.com/Nnadijoshuac) at commit `3daa4a5` (2 Dec 2026). Draw came 2nd of 604 at Solana's Stocklana hackathon. That code deposits xStocks into Kamino, borrows USDC and pays an address in one transaction.

Everything else is new and written for the Vibed Hackathon: the Vibed client, the card load flow and the app.
