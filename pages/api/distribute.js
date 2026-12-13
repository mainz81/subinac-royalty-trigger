const crypto = require("node:crypto");
const StellarSdk = require("@stellar/stellar-sdk");

const {
  DistributionError,
  RECIPIENT_DEFINITIONS,
  calculateSplit,
  parseXlmToStroops,
  publicSplit,
} = require("../../lib/distribution");

function getNetwork() {
  const requested = String(process.env.STELLAR_NETWORK || "public").toLowerCase();

  if (["public", "mainnet"].includes(requested)) {
    return {
      name: "public",
      horizonUrl: "https://horizon.stellar.org",
      passphrase: StellarSdk.Networks.PUBLIC,
    };
  }

  if (requested === "testnet") {
    return {
      name: "testnet",
      horizonUrl: "https://horizon-testnet.stellar.org",
      passphrase: StellarSdk.Networks.TESTNET,
    };
  }

  throw new DistributionError("INVALID_NETWORK", "STELLAR_NETWORK must be public or testnet.", 500);
}

function getWallets() {
  const wallets = Object.fromEntries(
    RECIPIENT_DEFINITIONS.map(({ envKey }) => [envKey, process.env[envKey]])
  );

  for (const { label, envKey } of RECIPIENT_DEFINITIONS) {
    const publicKey = wallets[envKey];
    if (!publicKey || !StellarSdk.StrKey.isValidEd25519PublicKey(publicKey)) {
      throw new DistributionError(
        "INVALID_RECIPIENT_CONFIGURATION",
        `${label} does not have a valid Stellar public address configured.`,
        500
      );
    }
  }

  return wallets;
}

function parseBearerToken(req) {
  const header = String(req.headers.authorization || "");
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}

function tokensMatch(actual, expected) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return (
    actualBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

function requireAccess(req) {
  const expected = process.env.TRIGGER_ACCESS_TOKEN;
  if (!expected) {
    throw new DistributionError(
      "ACCESS_NOT_CONFIGURED",
      "Distribution access has not been configured. No payment can be submitted.",
      503
    );
  }

  if (!tokensMatch(parseBearerToken(req), expected)) {
    throw new DistributionError("UNAUTHORIZED", "The distribution access code is not valid.", 401);
  }
}

function getSigningKeys() {
  const secrets = [process.env.PRIVATE_KEY, process.env.COSIGNER_PRIVATE_KEY].filter(Boolean);

  if (!secrets.length) {
    throw new DistributionError(
      "MISSING_PRIVATE_KEY",
      "No source signing key is configured. No payment can be submitted.",
      503
    );
  }

  const keypairs = [];
  const publicKeys = new Set();

  for (const secret of secrets) {
    if (!StellarSdk.StrKey.isValidEd25519SecretSeed(secret)) {
      throw new DistributionError(
        "INVALID_PRIVATE_KEY",
        "A configured Stellar signing key is invalid.",
        500
      );
    }

    const keypair = StellarSdk.Keypair.fromSecret(secret);
    if (!publicKeys.has(keypair.publicKey())) {
      publicKeys.add(keypair.publicKey());
      keypairs.push(keypair);
    }
  }

  return keypairs;
}

function analyzeAuthorization(account, keypairs) {
  const configuredPublicKeys = new Set(keypairs.map((keypair) => keypair.publicKey()));
  const availableWeight = account.signers.reduce(
    (total, signer) => total + (configuredPublicKeys.has(signer.key) ? signer.weight : 0),
    0
  );
  const requiredWeight = account.thresholds.med_threshold;
  const missingSigners = account.signers
    .filter((signer) => signer.weight > 0 && !configuredPublicKeys.has(signer.key))
    .map((signer) => ({ publicKey: signer.key, weight: signer.weight }));

  return {
    authorized: availableWeight >= requiredWeight,
    availableWeight,
    requiredWeight,
    missingSigners,
  };
}

function errorPayload(error) {
  if (error instanceof DistributionError) {
    return {
      status: error.status,
      body: {
        message: error.message,
        code: error.code,
        ...(error.details ? { details: error.details } : {}),
      },
    };
  }

  const responseData = error?.response?.data;
  const resultCodes = responseData?.extras?.result_codes;
  const transactionCode = resultCodes?.transaction;

  const friendlyMessages = {
    tx_bad_auth: "The sending account does not have enough authorized signer weight.",
    tx_insufficient_balance: "The sending account does not have enough spendable XLM.",
    tx_bad_seq: "The account sequence changed. Please try again.",
  };

  return {
    status: 502,
    body: {
      message: friendlyMessages[transactionCode] || "Stellar rejected the transaction.",
      code: transactionCode || "STELLAR_SUBMISSION_FAILED",
      ...(resultCodes ? { resultCodes } : {}),
    },
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    let networkName = "unavailable";
    try {
      networkName = getNetwork().name;
    } catch {
      // The detailed configuration error is returned by POST without exposing secrets.
    }

    return res.status(200).json({
      service: "Subinac Royalty Trigger",
      network: networkName,
      paymentsEnabled: process.env.PAYMENTS_ENABLED === "true",
      accessProtected: Boolean(process.env.TRIGGER_ACCESS_TOKEN),
      sourceKeyConfigured: Boolean(process.env.PRIVATE_KEY),
      cosignerConfigured: Boolean(process.env.COSIGNER_PRIVATE_KEY),
      percentages: RECIPIENT_DEFINITIONS.map(({ label, basisPoints }) => ({
        label,
        percent: Number(basisPoints) / 100,
      })),
    });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ message: "Method not allowed", code: "METHOD_NOT_ALLOWED" });
  }

  try {
    const action = req.body?.action || "preview";
    const split = calculateSplit(req.body?.amount);
    const wallets = getWallets();
    const preview = publicSplit(split, wallets);

    if (action === "preview") {
      return res.status(200).json({ message: "Preview ready. No payment was sent.", preview });
    }

    if (!["check", "submit"].includes(action)) {
      throw new DistributionError("INVALID_ACTION", "Unknown distribution action.");
    }

    requireAccess(req);

    const network = getNetwork();
    const keypairs = getSigningKeys();
    const server = new StellarSdk.Horizon.Server(network.horizonUrl);
    const sourcePublicKey = keypairs[0].publicKey();
    const account = await server.loadAccount(sourcePublicKey);
    const authorization = analyzeAuthorization(account, keypairs);

    if (!authorization.authorized) {
      throw new DistributionError(
        "INSUFFICIENT_SIGNER_WEIGHT",
        `The configured keys provide signer weight ${authorization.availableWeight}, but this account requires ${authorization.requiredWeight}. No payment was sent.`,
        409,
        authorization
      );
    }

    if (action === "check") {
      return res.status(200).json({
        message: "Signing authority is ready. No payment was sent.",
        sourcePublicKey,
        authorization,
        preview,
      });
    }

    if (process.env.PAYMENTS_ENABLED !== "true") {
      throw new DistributionError(
        "PAYMENTS_DISABLED",
        "Payments are safely disabled. The preview and readiness check remain available.",
        423
      );
    }

    if (req.body?.confirm !== true) {
      throw new DistributionError(
        "CONFIRMATION_REQUIRED",
        "Review the exact split and confirm it before submitting."
      );
    }

    const configuredLimit = process.env.MAX_DISTRIBUTION_XLM;
    if (configuredLimit) {
      const maxStroops = parseXlmToStroops(configuredLimit);
      if (split.totalStroops > maxStroops) {
        throw new DistributionError(
          "AMOUNT_EXCEEDS_LIMIT",
          `The amount exceeds the configured ${configuredLimit} XLM safety limit.`
        );
      }
    }

    const fee = await server.fetchBaseFee();
    let builder = new StellarSdk.TransactionBuilder(account, {
      fee: String(fee),
      networkPassphrase: network.passphrase,
    }).addMemo(StellarSdk.Memo.text("SUBINAC-ROYALTY"));

    for (const share of preview.shares) {
      builder = builder.addOperation(
        StellarSdk.Operation.payment({
          destination: share.publicKey,
          asset: StellarSdk.Asset.native(),
          amount: share.amount,
        })
      );
    }

    const transaction = builder.setTimeout(180).build();
    for (const keypair of keypairs) transaction.sign(keypair);

    const result = await server.submitTransaction(transaction);

    return res.status(200).json({
      message: "Royalty distribution completed.",
      transactionHash: result.hash,
      ledger: result.ledger,
      preview,
    });
  } catch (error) {
    const { status, body } = errorPayload(error);
    console.error("Subinac distribution error", {
      code: body.code,
      status,
      resultCodes: body.resultCodes,
    });
    return res.status(status).json(body);
  }
}
