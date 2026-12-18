
import { useCallback, useEffect, useState } from "react";
import "./App.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  "https://073rde02c1.execute-api.ap-southeast-2.amazonaws.com"
).replace(/\/$/, "");

async function fetchJson(url) {
  const response = await fetch(url);
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || `Request failed (${response.status})`);
  }

  if (typeof result.body === "string") {
    return JSON.parse(result.body);
  }

  return result;
}

function formatDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not available";

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function App() {
  const [inventory, setInventory] = useState(null);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [inventoryError, setInventoryError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const [reference, setReference] = useState("");
  const [delivery, setDelivery] = useState(null);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [deliveryError, setDeliveryError] = useState("");
  const [searched, setSearched] = useState(false);

  const loadInventory = useCallback(async () => {
    try {
      setInventoryError("");
      const data = await fetchJson(`${API_BASE_URL}/inventory`);
      setInventory(data.inventory || data);
      setLastUpdated(new Date());
    } catch (error) {
      setInventoryError(error.message || "Unable to load inventory.");
    } finally {
      setInventoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInventory();

    const interval = setInterval(loadInventory, 60000);
    return () => clearInterval(interval);
  }, [loadInventory]);

  async function handleDeliverySearch(event) {
    event.preventDefault();

    const normalizedReference = reference.trim().toUpperCase();

    if (!/^DEL-\d{4}-[A-F0-9]{8}$/.test(normalizedReference)) {
      setDelivery(null);
      setSearched(true);
      setDeliveryError(
        "Enter a valid reference, such as DEL-2026-1234ABCD."
      );
      return;
    }

    setDeliveryLoading(true);
    setDeliveryError("");
    setDelivery(null);
    setSearched(true);

    try {
      const data = await fetchJson(
        `${API_BASE_URL}/deliveries/${encodeURIComponent(normalizedReference)}`
      );

      const record = data.delivery || data.record || data;
      setDelivery(record);
    } catch (error) {
      setDeliveryError(
        error.message || "No public delivery record was found for this reference."
      );
    } finally {
      setDeliveryLoading(false);
    }
  }

  const stats = [
    {
      label: "Available blankets",
      value: inventory?.totalAvailable ?? 0,
      description: "Ready for allocation",
    },
    {
      label: "Reserved blankets",
      value: inventory?.totalReserved ?? 0,
      description: "Allocated to requests",
    },
    {
      label: "Delivered blankets",
      value: inventory?.totalDelivered ?? 0,
      description: "Successfully delivered",
    },
    {
      label: "Available bundles",
      value: inventory?.bundleCount ?? 0,
      description: "Verified inventory bundles",
    },
  ];

  const journeySteps = [
    {
      number: "01",
      symbol: "✳",
      label: "DONATE",
      title: "Warmth begins with giving.",
      description:
        "Blankets enter the network as recorded inventory, ready to be organised and allocated.",
    },
    {
      number: "02",
      symbol: "⌘",
      label: "COORDINATE",
      title: "Every request matters.",
      description:
        "Shelter needs help guide allocation so available blankets can reach communities that need them.",
    },
    {
      number: "03",
      symbol: "↗",
      label: "DELIVER",
      title: "Care completes the journey.",
      description:
        "Delivery records make the movement of blankets more transparent and easier to follow.",
    },
  ];

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#" aria-label="Blanket Run home">
          <span className="brand-mark">B</span>
          <span>
            blanket<span className="brand-light">run</span>
          </span>
        </a>

        <nav className="main-nav" aria-label="Main navigation">
          <a href="#transparency">Transparency</a>
          <a href="#tracking">Track delivery</a>
        </nav>

        <a className="header-cta" href="#tracking">
          Track a delivery <span aria-hidden="true">↗</span>
        </a>
      </header>

      <main>
        <section className="hero-section">
          <div className="hero-content">
            <div className="eyebrow">
              <span className="status-dot" />
              AWS-POWERED WINTER RELIEF COORDINATION
            </div>

            <h1>
              From donated warmth
              <br />
              to <span>delivered warmth.</span>
            </h1>

            <p className="hero-description">
              Connecting donated blankets with shelters and communities
              through transparent inventory, intelligent allocation, and
              reliable delivery coordination.
            </p>

            <div className="hero-actions">
              <a className="primary-button" href="#transparency">
                Explore transparency <span aria-hidden="true">→</span>
              </a>
              <a className="secondary-button" href="#tracking">
                Track a delivery
              </a>
            </div>

            <div className="hero-note">
              <span aria-hidden="true">✳</span>
              Every verified blanket counts.
            </div>
          </div>

          <div
            className="hero-visual"
            role="img"
            aria-label="Illustration of a folded blanket representing winter relief"
          >
            <div className="visual-glow" />
            <div className="visual-card visual-card-back">
              <span className="visual-symbol">❄</span>
            </div>
            <div className="visual-card visual-card-front">
              <div className="blanket-illustration">
                <div className="blanket-fold fold-one" />
                <div className="blanket-fold fold-two" />
                <div className="blanket-fold fold-three" />
              </div>
              <div className="visual-caption">
                <span>WARMTH IN MOTION</span>
                <strong>One community. One purpose.</strong>
              </div>
            </div>
            <div className="floating-label">
              <span className="floating-icon">✓</span>
              Verified inventory
            </div>
          </div>
        </section>

        <section className="trust-strip" aria-label="Platform principles">
          <div>
            <span className="trust-icon">◎</span>
            Verified donations
          </div>
          <div>
            <span className="trust-icon">↗</span>
            Traceable deliveries
          </div>
          <div>
            <span className="trust-icon">⌘</span>
            AWS-powered coordination
          </div>
        </section>

        <section className="journey-section" aria-labelledby="journey-title">
          <div className="journey-heading">
            <div className="eyebrow">THE JOURNEY OF A BLANKET</div>
            <h2 id="journey-title">A blanket is more than a donation.</h2>
            <p>
              It is warmth, dignity, and care reaching someone who needs it.
              Here is how Blanket Run helps connect each part of that journey.
            </p>
          </div>

          <div className="journey-steps">
            {journeySteps.map((step, index) => (
              <article className="journey-card" key={step.number}>
                <div className="journey-card-top">
                  <span className="journey-number">{step.number}</span>
                  <span className="journey-symbol" aria-hidden="true">
                    {step.symbol}
                  </span>
                </div>

                <div className="journey-card-content">
                  <span className="journey-label">{step.label}</span>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </div>

                {index < journeySteps.length - 1 && (
                  <span className="journey-connector" aria-hidden="true">
                    →
                  </span>
                )}
              </article>
            ))}
          </div>

          <div className="journey-footnote">
            <span aria-hidden="true">✳</span>
            Built around accountability at every step.
          </div>
        </section>

        <section className="transparency-section" id="transparency">
          <div className="section-heading">
            <div>
              <div className="eyebrow">PUBLIC TRANSPARENCY</div>
              <h2>Relief, made visible.</h2>
              <p>
                A live overview of verified blanket inventory and delivery
                activity across the network.
              </p>
            </div>

            <button
              className="refresh-button"
              type="button"
              onClick={loadInventory}
              disabled={inventoryLoading}
            >
              ↻ Refresh data
            </button>
          </div>

          {inventoryError && (
            <div className="error-banner" role="alert">
              Unable to load live inventory: {inventoryError}
            </div>
          )}

          <div className="stats-grid">
            {stats.map((stat, index) => (
              <article className="stat-card" key={stat.label}>
                <div className={`stat-icon stat-icon-${index}`}>
                  {["▤", "◷", "✓", "▦"][index]}
                </div>
                <div className="stat-value">
                  {inventoryLoading ? "—" : stat.value.toLocaleString("en-IN")}
                </div>
                <h3>{stat.label}</h3>
                <p>{stat.description}</p>
              </article>
            ))}
          </div>

          <div className="data-footnote">
            <span className="live-indicator" />
            {inventoryLoading
              ? "Connecting to live inventory..."
              : `Connected to public inventory API${
                  lastUpdated ? ` · Updated ${formatDate(lastUpdated)}` : ""
                }`}
            <span className="auto-refresh">
              Auto-refreshes every 60 seconds
            </span>
          </div>
        </section>

        <section className="tracking-section" id="tracking">
          <div className="tracking-intro">
            <div className="eyebrow">DELIVERY TRANSPARENCY</div>
            <h2>Follow the warmth.</h2>
            <p>
              Enter your public delivery reference to check the latest
              recorded status of a blanket delivery.
            </p>
            <div className="tracking-example">
              <span>REFERENCE FORMAT</span>
              <code>DEL-2026-XXXXXXXX</code>
            </div>
          </div>

          <div className="tracking-panel">
            <div className="tracking-panel-heading">
              <span className="tracking-icon">⌕</span>
              <div>
                <h3>Track a delivery</h3>
                <p>Look up a public delivery record.</p>
              </div>
            </div>

            <form onSubmit={handleDeliverySearch}>
              <label htmlFor="delivery-reference">Delivery reference</label>
              <input
                id="delivery-reference"
                type="text"
                placeholder="DEL-2026-XXXXXXXX"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                maxLength={17}
                required
              />
              <button
                className="primary-button search-button"
                type="submit"
                disabled={deliveryLoading}
              >
                {deliveryLoading ? "Searching..." : "Find delivery →"}
              </button>
            </form>

            {searched && deliveryError && (
              <div className="lookup-message lookup-error" role="alert">
                {deliveryError}
              </div>
            )}

            {delivery && (
              <div className="lookup-result">
                <div className="result-heading">
                  <span>Delivery record found</span>
                  <span className="result-status">
                    {delivery.status || "Status unavailable"}
                  </span>
                </div>
                <p>
                  Reference:{" "}
                  <strong>
                    {delivery.deliveryReference || reference.toUpperCase()}
                  </strong>
                </p>
                {delivery.shelterName && <p>Shelter: {delivery.shelterName}</p>}
                {delivery.quantity != null && (
                  <p>Quantity: {delivery.quantity}</p>
                )}
                {delivery.deliveredAt && (
                  <p>Delivered: {formatDate(delivery.deliveredAt)}</p>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="closing-section">
          <div className="closing-symbol">✳</div>
          <h2>Warmth travels further when we work together.</h2>
          <p>
            Every donation, every verified request, and every completed
            delivery moves us closer to a warmer community.
          </p>
        </section>
      </main>

      <footer className="site-footer">
        <a className="brand footer-brand" href="#">
          <span className="brand-mark">B</span>
          <span>
            blanket<span className="brand-light">run</span>
          </span>
        </a>
        <p>From donated warmth to delivered warmth.</p>
        <span>Built for communities. Powered by AWS.</span>
      </footer>
    </div>
  );
}

export default App;
