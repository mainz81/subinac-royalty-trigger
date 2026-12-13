# Subinac Royalty Trigger

The original Vercel-hosted XLM royalty distributor for the five Subinac destinations.

## Royalty schedule

- Michael / RPTLN: 21.25%
- Canibus: 21.25%
- Phaze: 21.25%
- Shan: 21.25%
- Core Phore Tech Fund: 15%

Calculations use integer stroops. Any indivisible final stroop remainder is assigned to Core Phore so the five payments always equal the entered total.

## Safety model

- `PAYMENTS_ENABLED` must equal `true` before a transaction can be submitted.
- `TRIGGER_ACCESS_TOKEN` is required for signer checks and submissions.
- `PRIVATE_KEY` supplies the source account signature.
- `COSIGNER_PRIVATE_KEY` supplies an optional second signature for a multisignature source account.
- The server checks the live account's medium threshold and signer weights before building a payment.
- Preview mode never loads signing keys and never submits a transaction.

Keep all secret values in Vercel environment variables. Never place a secret key or access token in `.env.example`, Git, screenshots, issues, or chat.

## Local verification

```bash
npm ci
npm test
npm run build
```

Keep `PAYMENTS_ENABLED=false` during development and verification.
