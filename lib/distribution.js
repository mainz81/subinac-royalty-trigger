const STROOPS_PER_XLM = 10_000_000n;
const TOTAL_BASIS_POINTS = 10_000n;

const RECIPIENT_DEFINITIONS = Object.freeze([
  Object.freeze({ label: "Michael / RPTLN", envKey: "RPTLN_WALLET", basisPoints: 2125n }),
  Object.freeze({ label: "Canibus", envKey: "CANIBUS_WALLET", basisPoints: 2125n }),
  Object.freeze({ label: "Phaze", envKey: "PHAZE_WALLET", basisPoints: 2125n }),
  Object.freeze({ label: "Shan", envKey: "SHAN_WALLET", basisPoints: 2125n }),
  Object.freeze({ label: "Core Phore Tech Fund", envKey: "COREPHORE_WALLET", basisPoints: 1500n }),
]);

class DistributionError extends Error {
  constructor(code, message, status = 400, details = undefined) {
    super(message);
    this.name = "DistributionError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function parseXlmToStroops(value) {
  const normalized = String(value ?? "").trim();
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,7}))?$/.exec(normalized);

  if (!match) {
    throw new DistributionError(
      "INVALID_AMOUNT",
      "Enter a positive XLM amount with no more than seven decimal places."
    );
  }

  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] || "").padEnd(7, "0") || "0");
  const stroops = whole * STROOPS_PER_XLM + fraction;

  if (stroops <= 0n) {
    throw new DistributionError("INVALID_AMOUNT", "The distribution amount must be greater than zero.");
  }

  return stroops;
}

function formatStroops(stroops) {
  const whole = stroops / STROOPS_PER_XLM;
  const fraction = (stroops % STROOPS_PER_XLM).toString().padStart(7, "0");
  return `${whole}.${fraction}`;
}

function calculateSplit(value) {
  const totalStroops = parseXlmToStroops(value);
  let allocated = 0n;

  const shares = RECIPIENT_DEFINITIONS.map((recipient, index) => {
    const isFinalRecipient = index === RECIPIENT_DEFINITIONS.length - 1;
    const stroops = isFinalRecipient
      ? totalStroops - allocated
      : (totalStroops * recipient.basisPoints) / TOTAL_BASIS_POINTS;

    allocated += stroops;

    return {
      ...recipient,
      basisPoints: Number(recipient.basisPoints),
      percent: Number(recipient.basisPoints) / 100,
      stroops,
      amount: formatStroops(stroops),
    };
  });

  if (shares.some((share) => share.stroops <= 0n)) {
    throw new DistributionError(
      "AMOUNT_TOO_SMALL",
      "The amount is too small to create five positive XLM payments."
    );
  }

  return {
    totalStroops,
    amount: formatStroops(totalStroops),
    shares,
  };
}

function publicSplit(split, wallets) {
  return {
    amount: split.amount,
    shares: split.shares.map(({ label, envKey, basisPoints, percent, amount }) => ({
      label,
      publicKey: wallets[envKey],
      basisPoints,
      percent,
      amount,
    })),
  };
}

module.exports = {
  DistributionError,
  RECIPIENT_DEFINITIONS,
  STROOPS_PER_XLM,
  calculateSplit,
  formatStroops,
  parseXlmToStroops,
  publicSplit,
};
