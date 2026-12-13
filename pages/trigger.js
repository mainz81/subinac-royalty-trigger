import Head from "next/head";
import Link from "next/link";
import { useEffect, useState } from "react";

const cardStyle = {
  width: "min(100%, 620px)",
  boxSizing: "border-box",
  background: "rgba(35, 35, 59, 0.96)",
  padding: "clamp(20px, 5vw, 30px)",
  borderRadius: 18,
  boxShadow: "0 14px 40px #0007",
};

function shortAddress(address) {
  return address ? `${address.slice(0, 7)}…${address.slice(-7)}` : "Not configured";
}

async function readJson(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`The server returned an unreadable response (${response.status}).`);
  }
}

export default function Trigger() {
  const [amount, setAmount] = useState("5");
  const [accessCode, setAccessCode] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState("");
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let active = true;
    fetch("/api/distribute")
      .then(readJson)
      .then((data) => active && setStatus(data))
      .catch(() => active && setStatus({ paymentsEnabled: false, unavailable: true }));
    return () => {
      active = false;
    };
  }, []);

  async function request(action) {
    setLoading(action);
    setResult(null);

    try {
      const response = await fetch("/api/distribute", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessCode ? { Authorization: `Bearer ${accessCode}` } : {}),
        },
        body: JSON.stringify({ action, amount, confirm: action === "submit" && confirmed }),
      });
      const data = await readJson(response);
      setResult({ ...data, ok: response.ok });
    } catch (error) {
      setResult({ ok: false, message: error.message || "The request could not be completed." });
    } finally {
      setLoading("");
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    request("preview");
  }

  return (
    <>
      <Head>
        <title>Subinac Royalty Trigger</title>
        <meta name="description" content="Preview and distribute Subinac XLM royalties." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <main className="page-shell">
        <section className="hero">
          <p className="eyebrow">Subinac Royalty System</p>
          <h1>💫 Royalty Trigger</h1>
          <p className="subtitle">The original five-way XLM distributor, restored with safer authorization checks.</p>
        </section>

        <div className={`status ${status?.paymentsEnabled ? "status-live" : "status-safe"}`} role="status">
          <strong>{status?.paymentsEnabled ? "Live payment mode" : "Safe mode"}</strong>
          <span>
            {status?.paymentsEnabled
              ? "Payments can be submitted after a preview, access check, and confirmation."
              : "Payments are disabled. Previews and signer checks cannot move XLM."}
          </span>
        </div>

        <form onSubmit={handleSubmit} style={cardStyle}>
          <label className="field-label" htmlFor="amount">XLM amount</label>
          <input
            id="amount"
            className="input"
            type="text"
            inputMode="decimal"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              setConfirmed(false);
            }}
            placeholder="5.0000000"
            autoComplete="off"
            required
          />

          <button className="button button-primary" type="submit" disabled={Boolean(loading) || !amount}>
            {loading === "preview" ? "Calculating…" : "Preview exact split"}
          </button>

          <div className="divider" />

          <label className="field-label" htmlFor="accessCode">Private access code</label>
          <input
            id="accessCode"
            className="input"
            type="password"
            value={accessCode}
            onChange={(event) => setAccessCode(event.target.value)}
            placeholder="Required for readiness or payment"
            autoComplete="current-password"
          />

          <button
            className="button button-secondary"
            type="button"
            onClick={() => request("check")}
            disabled={Boolean(loading) || !amount || !accessCode}
          >
            {loading === "check" ? "Checking…" : "Check signer readiness — no payment"}
          </button>

          <label className="confirmation">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>I reviewed the preview and approve this exact distribution.</span>
          </label>

          <button
            className="button button-danger"
            type="button"
            onClick={() => request("submit")}
            disabled={Boolean(loading) || !status?.paymentsEnabled || !confirmed || !amount || !accessCode}
          >
            {loading === "submit" ? "Submitting…" : "Distribute XLM"}
          </button>
        </form>

        {result && (
          <section className={`result ${result.ok ? "result-ok" : "result-error"}`} aria-live="polite">
            <h2>{result.ok ? "Ready" : "Action needed"}</h2>
            <p>{result.message}</p>

            {result.details?.requiredWeight !== undefined && (
              <p>
                Configured signer weight: <strong>{result.details.availableWeight}</strong> of required{" "}
                <strong>{result.details.requiredWeight}</strong>.
              </p>
            )}

            {result.preview && (
              <div className="split-list">
                {result.preview.shares.map((share) => (
                  <div className="split-row" key={share.label}>
                    <div>
                      <strong>{share.label}</strong>
                      <small>{share.percent}% · {shortAddress(share.publicKey)}</small>
                    </div>
                    <strong>{share.amount} XLM</strong>
                  </div>
                ))}
                <div className="split-total">
                  <span>Total</span>
                  <strong>{result.preview.amount} XLM</strong>
                </div>
              </div>
            )}

            {result.transactionHash && (
              <p className="hash">Transaction: {result.transactionHash}</p>
            )}
          </section>
        )}

        <Link className="home-link" href="/">Return to the Subinac altar</Link>
      </main>

      <style jsx global>{`
        * { box-sizing: border-box; }
        html, body, #__next { min-height: 100%; }
        body { margin: 0; background: #171723; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
        button, input { font: inherit; }
        .page-shell { min-height: 100vh; padding: 42px 16px 56px; background: radial-gradient(circle at top, #39374f 0%, #252633 44%, #171723 100%); color: #fff; display: flex; flex-direction: column; align-items: center; gap: 22px; }
        .hero { width: min(100%, 720px); text-align: center; }
        .eyebrow { margin: 0 0 8px; color: #f3c56b; font-size: .78rem; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; }
        h1 { margin: 0; color: #ffd97a; font-family: Georgia, serif; font-size: clamp(2.35rem, 10vw, 4.35rem); line-height: .98; }
        .subtitle { margin: 16px auto 0; max-width: 590px; color: #e7e4ef; line-height: 1.55; }
        .status { width: min(100%, 620px); padding: 14px 16px; border-radius: 12px; display: grid; gap: 4px; border: 1px solid transparent; }
        .status span { font-size: .9rem; line-height: 1.4; }
        .status-safe { background: #17352f; border-color: #3e8b76; }
        .status-live { background: #4b321b; border-color: #d99c4b; }
        .field-label { display: block; margin: 0 0 8px; font-weight: 750; }
        .input { width: 100%; min-height: 48px; padding: 11px 13px; border: 1px solid #77758c; border-radius: 9px; background: #fff; color: #171723; }
        .input:focus { outline: 3px solid #f3c56b55; border-color: #f3c56b; }
        .button { width: 100%; min-height: 48px; margin-top: 14px; padding: 11px 16px; border: 0; border-radius: 10px; font-weight: 800; cursor: pointer; }
        .button:disabled { cursor: not-allowed; opacity: .46; }
        .button-primary { background: #f3c56b; color: #1d1d27; }
        .button-secondary { background: #56536e; color: #fff; }
        .button-danger { background: #bb4f51; color: #fff; }
        .divider { height: 1px; margin: 26px 0 22px; background: #ffffff20; }
        .confirmation { margin-top: 20px; display: flex; align-items: flex-start; gap: 10px; color: #e9e7ef; font-size: .9rem; line-height: 1.4; }
        .confirmation input { margin-top: 3px; width: 18px; height: 18px; accent-color: #f3c56b; flex: 0 0 auto; }
        .result { width: min(100%, 620px); padding: 20px; border-radius: 16px; border: 1px solid transparent; overflow-wrap: anywhere; }
        .result h2 { margin: 0 0 8px; font-size: 1.2rem; }
        .result p { margin: 8px 0; line-height: 1.45; }
        .result-ok { background: #17352f; border-color: #3e8b76; }
        .result-error { background: #44262e; border-color: #b85a6c; }
        .split-list { margin-top: 18px; border-top: 1px solid #ffffff22; }
        .split-row, .split-total { padding: 13px 0; display: flex; justify-content: space-between; align-items: center; gap: 15px; border-bottom: 1px solid #ffffff18; }
        .split-row > div { min-width: 0; display: grid; gap: 3px; }
        .split-row small { color: #c9c5d2; overflow-wrap: anywhere; }
        .split-row > strong, .split-total > strong { white-space: nowrap; color: #ffd97a; }
        .split-total { font-size: 1.05rem; }
        .hash { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .78rem; }
        .home-link { color: #ffd97a; text-underline-offset: 4px; }
        @media (max-width: 520px) {
          .page-shell { padding-top: 30px; }
          .split-row { align-items: flex-start; flex-direction: column; gap: 7px; }
        }
      `}</style>
    </>
  );
}
