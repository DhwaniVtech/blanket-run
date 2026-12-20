
import { useCallback, useEffect, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import "./App.css";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  "https://073rde02c1.execute-api.ap-southeast-2.amazonaws.com"
).replace(/\/$/, "");

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);

  let result = {};

  try {
    result = await response.json();
  } catch {
    result = {};
  }

  if (!response.ok) {
    throw new Error(
      result.message || ("Request failed (" + response.status + ")")
    );
  }

  if (typeof result.body === "string") {
    try {
      return JSON.parse(result.body);
    } catch {
      return result;
    }
  }

  return result;
}

function formatDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function App() {
  const {
    isAuthenticated,
    isLoading: authLoading,
    user,
    loginWithRedirect,
    logout,
    getAccessTokenSilently,
  } = useAuth0();

  const getApiToken = useCallback(() => {
    return getAccessTokenSilently({
      authorizationParams: {
        audience: import.meta.env.VITE_AUTH0_AUDIENCE,
      },
    });
  }, [getAccessTokenSilently]);

  const [inventory, setInventory] = useState(null);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [inventoryError, setInventoryError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const [reference, setReference] = useState("");
  const [delivery, setDelivery] = useState(null);
  const [deliveryLoading, setDeliveryLoading] = useState(false);
  const [deliveryError, setDeliveryError] = useState("");
  const [searched, setSearched] = useState(false);

  const [challengeState, setChallengeState] = useState(null);
  const [challengeLoading, setChallengeLoading] = useState(true);
  const [challengeError, setChallengeError] = useState("");
  const [challengeNotice, setChallengeNotice] = useState("");
  const [claimLoading, setClaimLoading] = useState(false);
  const [rerouteQuantity, setRerouteQuantity] = useState("4");
  const [rerouteLoading, setRerouteLoading] = useState(false);

  const [adminTestLoading, setAdminTestLoading] = useState(false);
  const [adminTestResult, setAdminTestResult] = useState("");

  const [collectionDonationId, setCollectionDonationId] = useState("");
  const [verifiedQuantity, setVerifiedQuantity] = useState("");
  const [collectionLoading, setCollectionLoading] = useState(false);
  const [collectionError, setCollectionError] = useState("");
  const [collectionSuccess, setCollectionSuccess] = useState("");

  const emptyDonationForm = {
    organizationName: "",
    organizationType: "NGO",
    administratorName: "",
    designation: "",
    contactNumber: "",
    email: "",
    address: "",
    estimatedQuantity: "",
    blanketCondition: "GENTLY_USED",
    preferredPickupDate: "",
    additionalInformation: "",
  };

  const [donationForm, setDonationForm] = useState(emptyDonationForm);
  const [donationLoading, setDonationLoading] = useState(false);
  const [donationError, setDonationError] = useState("");
  const [donationSuccess, setDonationSuccess] = useState("");

  const loadInventory = useCallback(async () => {
    try {
      setInventoryError("");

      const data = await fetchJson(
        API_BASE_URL + "/inventory"
      );

      setInventory(data.inventory || data);
      setLastUpdated(new Date());
    } catch (error) {
      setInventoryError(
        error.message || "Unable to load inventory."
      );
    } finally {
      setInventoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = setTimeout(loadInventory, 0);
    const interval = setInterval(loadInventory, 60000);

    return () => {
      clearTimeout(initialLoad);
      clearInterval(interval);
    };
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
        API_BASE_URL +
          "/deliveries/" +
          encodeURIComponent(normalizedReference)
      );

      const record = data.delivery || data.record || data;
      setDelivery(record);
    } catch (error) {
      setDeliveryError(
        error.message ||
          "No public delivery record was found for this reference."
      );
    } finally {
      setDeliveryLoading(false);
    }
  }

  const loadChallengeState = useCallback(async () => {
    if (authLoading) return;

    if (!isAuthenticated) {
      setChallengeState(null);
      setChallengeError("");
      setChallengeLoading(false);
      return;
    }

    try {
      setChallengeLoading(true);
      setChallengeError("");

      const token = await getApiToken();

      const data = await fetchJson(
        API_BASE_URL + "/challenge/state",
        {
          headers: {
            Authorization: "Bearer " + token,
          },
        }
      );

      setChallengeState(data);
    } catch (error) {
      setChallengeState(null);
      setChallengeError(
        error.message || "Unable to load challenge state."
      );
    } finally {
      setChallengeLoading(false);
    }
  }, [authLoading, isAuthenticated, getApiToken]);

  useEffect(() => {
    if (!authLoading) {
      loadChallengeState();
    }
  }, [authLoading, loadChallengeState]);

  async function handleChallengeClaim() {
    setClaimLoading(true);
    setChallengeError("");
    setChallengeNotice("");

    try {
      const token = await getApiToken();

      const result = await fetchJson(
        API_BASE_URL + "/challenge/claim",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({
            reservationId: "TEST-CLAIM-RES",
          }),
        }
      );

      setChallengeNotice(
        result.message || "Claim completed."
      );

      await loadChallengeState();
    } catch (error) {
      setChallengeError(
        error.message || "Unable to claim reservation."
      );
    } finally {
      setClaimLoading(false);
    }
  }

  async function handleChallengeReroute() {
    if (!challengeState?.reroute) return;

    const quantity = Number(rerouteQuantity);

    const maxReroutableQuantity = Math.min(
      challengeState.reroute.reservation.quantity,
      challengeState.reroute.sourceRequest.allocatedQuantity,
      challengeState.reroute.targetRequest.remainingQuantity
    );

    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > maxReroutableQuantity
    ) {
      setChallengeError(
        "Enter a whole number between 1 and " +
          maxReroutableQuantity +
          "."
      );
      return;
    }

    setRerouteLoading(true);
    setChallengeError("");
    setChallengeNotice("");

    try {
      const idempotencyKey =
        "reroute-" +
        Date.now() +
        "-" +
        Math.random().toString(36).slice(2, 10);

      const token = await getApiToken();

      const result = await fetchJson(
        API_BASE_URL + "/challenge/reroute",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({
            quantity: quantity,
          }),
        }
      );

      setChallengeNotice(
        result.message || "Reroute completed."
      );

      await loadChallengeState();
    } catch (error) {
      setChallengeError(
        error.message || "Unable to reroute reservation."
      );
    } finally {
      setRerouteLoading(false);
    }
  }

  async function handleAdminAuthorizationTest() {
    setAdminTestLoading(true);
    setAdminTestResult("");

    try {
      const token = await getApiToken();

      const response = await fetch(
        API_BASE_URL +
          "/donations/DON-2026-AAAAAAAA/collect",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({
            verifiedQuantity: 1,
          }),
        }
      );

      let result = {};

      try {
        result = await response.json();
      } catch {
        result = {};
      }

      if (response.status === 404) {
        setAdminTestResult(
          "SUCCESS: ADMIN authorization passed. The endpoint reached the Lambda, which correctly reported that the test donation does not exist."
        );
      } else if (response.status === 403) {
        setAdminTestResult(
          "ADMIN authorization denied (403): " +
            (result.message || "Administrator access required.")
        );
      } else if (response.status === 401) {
        setAdminTestResult(
          "Authentication failed (401). Check the access token and Auth0 configuration."
        );
      } else {
        setAdminTestResult(
          "HTTP " +
            response.status +
            ": " +
            (result.message || JSON.stringify(result))
        );
      }
    } catch (error) {
      setAdminTestResult(
        "Test failed: " +
          (error.message || "Unable to contact the API.")
      );
    } finally {
      setAdminTestLoading(false);
    }
  }

  async function handleDonationCollection(event) {
    event.preventDefault();

    setCollectionError("");
    setCollectionSuccess("");

    if (!isAuthenticated) {
      setCollectionError("Please sign in before attempting collection.");
      return;
    }

    const donationId = collectionDonationId.trim().toUpperCase();
    const quantity = Number(verifiedQuantity);

    if (!/^DON-\d{4}-[A-F0-9]{8}$/.test(donationId)) {
      setCollectionError(
        "Enter a valid donation ID, such as DON-2026-1234ABCD."
      );
      return;
    }

    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      setCollectionError(
        "Verified quantity must be a positive whole number."
      );
      return;
    }

    setCollectionLoading(true);

    try {
      const token = await getApiToken();

      const result = await fetchJson(
        API_BASE_URL +
          "/donations/" +
          encodeURIComponent(donationId) +
          "/collect",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({
            verifiedQuantity: quantity,
          }),
        }
      );

      const bundleId = result.collection?.bundleId;

      setCollectionSuccess(
        (result.message || "Donation collection completed.") +
          (bundleId ? " Inventory bundle: " + bundleId : "")
      );

      setCollectionDonationId("");
      setVerifiedQuantity("");

      await loadInventory();
    } catch (error) {
      setCollectionError(
        error.message ||
          "Unable to collect this donation. Check the donation status and your administrator permissions."
      );
    } finally {
      setCollectionLoading(false);
    }
  }

  function handleDonationChange(event) {
    const { name, value } = event.target;

    setDonationForm((current) => ({
      ...current,
      [name]: value,
    }));
  }

  async function handleDonationSubmit(event) {
    event.preventDefault();

    setDonationLoading(true);
    setDonationError("");
    setDonationSuccess("");

    const payload = {
      ...donationForm,
      estimatedQuantity: Number(
        donationForm.estimatedQuantity
      ),
    };

    if (!payload.preferredPickupDate) {
      delete payload.preferredPickupDate;
    }

    if (!payload.additionalInformation.trim()) {
      delete payload.additionalInformation;
    }

    try {
      const result = await fetchJson(
        API_BASE_URL + "/donations",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }
      );

      setDonationSuccess(
        result.message ||
          "Your donation offer has been submitted successfully."
      );

      setDonationForm({ ...emptyDonationForm });
    } catch (error) {
      setDonationError(
        error.message || "Unable to submit your donation offer."
      );
    } finally {
      setDonationLoading(false);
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
          <a href="#challenge">Challenge Demo</a>
          <a href="#donate">Offer blankets</a>
        </nav>

        <a className="header-cta" href="#donate">
          Offer blankets <span aria-hidden="true">↗</span>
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
              <a className="primary-button" href="#donate">
                Offer blankets <span aria-hidden="true">→</span>
              </a>

              <a className="secondary-button" href="#transparency">
                Explore transparency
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
            <span className="trust-icon">◉</span>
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

            <h2 id="journey-title">
              A blanket is more than a donation.
            </h2>

            <p>
              It is warmth, dignity, and care reaching someone who needs it.
              Here is how Blanket Run helps connect each part of that journey.
            </p>
          </div>

          <div className="journey-steps">
            {journeySteps.map((step, index) => (
              <article className="journey-card" key={step.number}>
                <div className="journey-card-top">
                  <span className="journey-number">
                    {step.number}
                  </span>

                  <span className="journey-symbol" aria-hidden="true">
                    {step.symbol}
                  </span>
                </div>

                <div className="journey-card-content">
                  <span className="journey-label">
                    {step.label}
                  </span>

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

        <section className="donation-section" id="donate">
          <div className="donation-intro">
            <p className="eyebrow">PASS WARMTH FORWARD</p>

            <h2>Every blanket can make a difference.</h2>

            <p>
              Have blankets to share? Tell us a little about your donation.
              Our team will review your offer and coordinate the next steps.
            </p>

            <p className="donation-note">
              Your offer is not an instant pickup confirmation. Our team will
              contact you after reviewing the details.
            </p>
          </div>

          <div className="donation-panel">
            <div className="donation-panel-heading">
              <p className="eyebrow">DONATION OFFER</p>
              <h3>Let's bring warmth together.</h3>
              <p>Fields marked * are required.</p>
            </div>

            <form className="donation-form" onSubmit={handleDonationSubmit}>
              <div className="donation-form-grid">
                <label className="donation-field">
                  Organization / donor name *
                  <input
                    name="organizationName"
                    value={donationForm.organizationName}
                    onChange={handleDonationChange}
                    required
                  />
                </label>

                <label className="donation-field">
                  Donor type *
                  <select
                    name="organizationType"
                    value={donationForm.organizationType}
                    onChange={handleDonationChange}
                    required
                  >
                    <option value="RESIDENTIAL_SOCIETY">
                      Residential society
                    </option>
                    <option value="COLONY">Colony / community</option>
                    <option value="NGO">NGO / nonprofit</option>
                    <option value="COMPANY">Company</option>
                    <option value="INDIVIDUAL">Individual</option>
                    <option value="OTHER">Other</option>
                  </select>
                </label>

                <label className="donation-field">
                  Contact person *
                  <input
                    name="administratorName"
                    value={donationForm.administratorName}
                    onChange={handleDonationChange}
                    required
                  />
                </label>

                <label className="donation-field">
                  Designation *
                  <input
                    name="designation"
                    value={donationForm.designation}
                    onChange={handleDonationChange}
                    required
                  />
                </label>

                <label className="donation-field">
                  Phone number *
                  <input
                    type="tel"
                    name="contactNumber"
                    value={donationForm.contactNumber}
                    onChange={handleDonationChange}
                    required
                  />
                </label>

                <label className="donation-field">
                  Email address *
                  <input
                    type="email"
                    name="email"
                    value={donationForm.email}
                    onChange={handleDonationChange}
                    required
                  />
                </label>

                <label className="donation-field donation-field-wide">
                  Pickup address *
                  <textarea
                    name="address"
                    rows="3"
                    value={donationForm.address}
                    onChange={handleDonationChange}
                    required
                  />
                </label>

                <label className="donation-field">
                  Estimated blanket quantity *
                  <input
                    type="number"
                    name="estimatedQuantity"
                    min="1"
                    step="1"
                    value={donationForm.estimatedQuantity}
                    onChange={handleDonationChange}
                    required
                  />
                </label>

                <label className="donation-field">
                  Blanket condition *
                  <select
                    name="blanketCondition"
                    value={donationForm.blanketCondition}
                    onChange={handleDonationChange}
                    required
                  >
                    <option value="NEW">New</option>
                    <option value="GENTLY_USED">Gently used</option>
                  </select>
                </label>

                <label className="donation-field">
                  Preferred pickup date
                  <input
                    type="date"
                    name="preferredPickupDate"
                    value={donationForm.preferredPickupDate}
                    onChange={handleDonationChange}
                  />
                </label>

                <label className="donation-field donation-field-wide">
                  Anything else we should know?
                  <textarea
                    name="additionalInformation"
                    rows="3"
                    value={donationForm.additionalInformation}
                    onChange={handleDonationChange}
                  />
                </label>
              </div>

              {donationError && (
                <p className="donation-feedback donation-error" role="alert">
                  {donationError}
                </p>
              )}

              {donationSuccess && (
                <p className="donation-feedback donation-success" role="status">
                  {donationSuccess}
                </p>
              )}

              <button
                className="donation-submit"
                type="submit"
                disabled={donationLoading}
              >
                {donationLoading ? "Submitting..." : "Offer blankets →"}
              </button>

              <p className="donation-privacy">
                Your contact details are used to coordinate this donation offer.
              </p>
            </form>
          </div>
        </section>

        <section className="admin-section" id="admin-collection">
          <div className="section-heading">
            <div>
              <div className="eyebrow">ADMINISTRATOR OPERATIONS</div>
              <h2>Verify and collect donations.</h2>
              <p>
                Record the quantity physically verified at pickup. Successful
                collection creates the corresponding inventory bundle.
              </p>
            </div>
          </div>

          <div className="donation-panel">
            <div className="donation-panel-heading">
              <p className="eyebrow">PROTECTED OPERATION</p>
              <h3>Donation collection</h3>
              <p>
                Sign in with an account assigned the ADMIN role in Auth0.
                The backend independently verifies administrator permissions.
              </p>
            </div>

            {!isAuthenticated ? (
              <div className="challenge-auth-panel">
                <p>
                  Administrator sign-in is required to collect donations.
                </p>

                <button
                  className="primary-button"
                  type="button"
                  onClick={() => loginWithRedirect()}
                >
                  Sign in
                </button>
              </div>
            ) : (
              <form
                className="donation-form"
                onSubmit={handleDonationCollection}
              >
                <div className="donation-form-grid">
                  <label className="donation-field donation-field-wide">
                    Donation ID *
                    <input
                      type="text"
                      placeholder="DON-2026-1234ABCD"
                      value={collectionDonationId}
                      onChange={(event) =>
                        setCollectionDonationId(event.target.value)
                      }
                      required
                    />
                  </label>

                  <label className="donation-field donation-field-wide">
                    Physically verified blanket quantity *
                    <input
                      type="number"
                      min="1"
                      step="1"
                      placeholder="Enter actual collected quantity"
                      value={verifiedQuantity}
                      onChange={(event) =>
                        setVerifiedQuantity(event.target.value)
                      }
                      required
                    />
                  </label>
                </div>

                {collectionError && (
                  <p className="donation-feedback donation-error" role="alert">
                    {collectionError}
                  </p>
                )}

                {collectionSuccess && (
                  <p className="donation-feedback donation-success" role="status">
                    {collectionSuccess}
                  </p>
                )}

                <button
                  className="donation-submit"
                  type="submit"
                  disabled={collectionLoading}
                >
                  {collectionLoading
                    ? "Verifying collection..."
                    : "Verify and collect donation →"}
                </button>

                <p className="donation-privacy">
                  Only donations with PICKUP_SCHEDULED status can be collected.
                  Repeated collection with the same quantity is idempotent.
                </p>
              </form>
            )}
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
                <div className={"stat-icon stat-icon-" + index}>
                  {["▰", "◷", "✓", "▦"][index]}
                </div>

                <div className="stat-value">
                  {inventoryLoading
                    ? "—"
                    : stat.value.toLocaleString("en-IN")}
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
              : "Connected to public inventory API" +
                (lastUpdated
                  ? " · Updated " + formatDate(lastUpdated)
                  : "")}

            <span className="auto-refresh">
              Auto-refreshes every 60 seconds
            </span>
          </div>
        </section>

        <section className="challenge-section" id="challenge">
          <div className="section-heading challenge-heading">
            <div>
              <div className="eyebrow">INTERACTIVE AWS DEMONSTRATION</div>
              <h2>Coordination in action.</h2>
              <p>
                Explore reservation claims and request rerouting using isolated
                test records connected to the live AWS backend.
              </p>
            </div>

            <button
              className="refresh-button"
              type="button"
              onClick={loadChallengeState}
              disabled={challengeLoading || !isAuthenticated}
            >
              {challengeLoading ? "Refreshing..." : "Refresh demo"}
            </button>
          </div>

          <div className="challenge-disclaimer">
            <strong>TEST ENVIRONMENT</strong>
            <span>
              Actions affect demonstration records only, not real donations
              or volunteer assignments.
            </span>
          </div>

          {!authLoading && !isAuthenticated ? (
            <div className="challenge-auth-panel">
              <p>
                Sign in with an approved volunteer account to access the live
                coordination demo. Only accounts with volunteer permissions
                can claim or reroute reservations.
              </p>

              <button
                className="primary-button"
                type="button"
                onClick={() => loginWithRedirect()}
              >
                Sign in as volunteer
              </button>
            </div>
          ) : isAuthenticated ? (
            <div className="challenge-auth-panel">
              <span>
                Signed in as {user?.name || user?.email || "volunteer"}
              </span>

              <button
                className="refresh-button"
                type="button"
                onClick={handleAdminAuthorizationTest}
                disabled={adminTestLoading}
              >
                {adminTestLoading
                  ? "Testing ADMIN..."
                  : "Test ADMIN authorization"}
              </button>

              <button
                className="refresh-button"
                type="button"
                onClick={() =>
                  logout({
                    logoutParams: {
                      returnTo: window.location.origin,
                    },
                  })
                }
              >
                Sign out
              </button>

              {adminTestResult && (
                <p className="challenge-notice" role="status">
                  {adminTestResult}
                </p>
              )}
            </div>
          ) : null}

          {challengeError && (
            <div className="error-banner" role="alert">
              {challengeError.includes("Insufficient permissions")
                ? "Your account is signed in but does not have approved volunteer access yet."
                : challengeError}
            </div>
          )}

          {challengeNotice && (
            <div className="challenge-notice" role="status">
              {challengeNotice}
            </div>
          )}

          {authLoading ? (
            <div className="challenge-loading">
              Checking sign-in...
            </div>
          ) : !isAuthenticated ? null : challengeLoading &&
            !challengeState ? (
            <div className="challenge-loading">
              Loading live challenge data from AWS...
            </div>
          ) : challengeState ? (
            <div className="challenge-grid">
              <article className="challenge-card">
                <div className="challenge-card-top">
                  <span className="challenge-step">01 / CLAIM</span>
                  <span className="challenge-tag">
                    Reservation ownership
                  </span>
                </div>

                <h3>Claim a reservation.</h3>

                <p className="challenge-description">
                  Claim the reserved blankets using your signed-in volunteer
                  account. Only an unclaimed reservation can be claimed.
                </p>

                <div className="challenge-record">
                  <div>
                    <span>Reservation</span>
                    <strong>
                      {challengeState.claim.reservation.reservationId}
                    </strong>
                  </div>

                  <div>
                    <span>Quantity</span>
                    <strong>
                      {challengeState.claim.reservation.quantity} blankets
                    </strong>
                  </div>

                  <div>
                    <span>Status</span>
                    <strong>
                      {challengeState.claim.reservation.status}
                    </strong>
                  </div>

                  <div>
                    <span>Assigned volunteer</span>
                    <strong>
                      {challengeState.claim.reservation.volunteerId ||
                        "Unclaimed"}
                    </strong>
                  </div>

                  <div>
                    <span>Request</span>
                    <strong>
                      {challengeState.claim.request.requestId}
                    </strong>
                  </div>
                </div>

                <button
                  className="primary-button challenge-action"
                  type="button"
                  onClick={handleChallengeClaim}
                  disabled={
                    claimLoading ||
                    challengeLoading ||
                    Boolean(
                      challengeState.claim.reservation.volunteerId
                    ) ||
                    challengeState.claim.reservation.status !== "RESERVED"
                  }
                >
                  {claimLoading
                    ? "Claiming..."
                    : challengeState.claim.reservation.volunteerId
                      ? "Reservation already claimed"
                      : "Claim reservation"}
                </button>

                <p className="challenge-footnote">
                  Bundle and request quantities remain unchanged by a claim.
                </p>
              </article>

              <article className="challenge-card">
                <div className="challenge-card-top">
                  <span className="challenge-step">02 / REROUTE</span>
                  <span className="challenge-tag">
                    Request reallocation
                  </span>
                </div>

                <h3>Reroute a delivery.</h3>

                <p className="challenge-description">
                  Transfer part or all of an in-transit reservation from its
                  source request to the verified target request.
                </p>

                <div className="challenge-record">
                  <div>
                    <span>Reservation</span>
                    <strong>
                      {challengeState.reroute.reservation.reservationId}
                    </strong>
                  </div>

                  <div>
                    <span>Quantity</span>
                    <strong>
                      {challengeState.reroute.reservation.quantity} blankets
                    </strong>
                  </div>

                  <div>
                    <span>Volunteer</span>
                    <strong>
                      {challengeState.reroute.reservation.volunteerId ||
                        "Unassigned"}
                    </strong>
                  </div>

                  <div>
                    <span>Current request</span>
                    <strong>
                      {challengeState.reroute.reservation.requestId}
                    </strong>
                  </div>

                  <div>
                    <span>Target request</span>
                    <strong>
                      {challengeState.reroute.targetRequest.requestId}
                    </strong>
                  </div>

                  <div>
                    <span>Target remaining</span>
                    <strong>
                      {challengeState.reroute.targetRequest.remainingQuantity} blankets
                    </strong>
                  </div>
                </div>

                <label htmlFor="challenge-reroute-quantity">
                  Quantity to reroute
                </label>

                <input
                  id="challenge-reroute-quantity"
                  type="number"
                  min="1"
                  max={Math.min(
                    challengeState.reroute.reservation.quantity,
                    challengeState.reroute.sourceRequest.allocatedQuantity,
                    challengeState.reroute.targetRequest.remainingQuantity
                  )}
                  step="1"
                  value={rerouteQuantity}
                  onChange={(event) =>
                    setRerouteQuantity(event.target.value)
                  }
                  disabled={
                    rerouteLoading ||
                    challengeLoading ||
                    challengeState.reroute.reservation.status !== "IN_TRANSIT" ||
                    challengeState.reroute.reservation.requestId !==
                      challengeState.reroute.sourceRequest.requestId ||
                    !challengeState.reroute.reservation.volunteerId ||
                    challengeState.reroute.sourceRequest.allocatedQuantity <= 0 ||
                    challengeState.reroute.targetRequest.remainingQuantity <= 0
                  }
                />

                <button
                  className="primary-button challenge-action"
                  type="button"
                  onClick={handleChallengeReroute}
                  disabled={
                    rerouteLoading ||
                    challengeLoading ||
                    challengeState.reroute.reservation.status !== "IN_TRANSIT" ||
                    challengeState.reroute.reservation.requestId !==
                      challengeState.reroute.sourceRequest.requestId ||
                    !challengeState.reroute.reservation.volunteerId ||
                    challengeState.reroute.sourceRequest.allocatedQuantity <= 0 ||
                    challengeState.reroute.targetRequest.remainingQuantity <= 0
                  }
                >
                  {rerouteLoading
                    ? "Processing reroute..."
                    : challengeState.reroute.reservation.requestId !==
                        challengeState.reroute.sourceRequest.requestId
                      ? "Already rerouted"
                      : "Reroute reservation"}
                </button>

                <p className="challenge-footnote">
                  Each operation uses an idempotency key to prevent duplicate
                  processing.
                </p>
              </article>
            </div>
          ) : (
            <div className="challenge-loading">
              Challenge data is unavailable. Use Refresh demo to try again.
            </div>
          )}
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
              <span className="tracking-icon">◷</span>

              <div>
                <h3>Track a delivery</h3>
                <p>Look up a public delivery record.</p>
              </div>
            </div>

            <form onSubmit={handleDeliverySearch}>
              <label htmlFor="delivery-reference">
                Delivery reference
              </label>

              <input
                id="delivery-reference"
                type="text"
                placeholder="DEL-2026-XXXXXXXX"
                value={reference}
                onChange={(event) =>
                  setReference(event.target.value)
                }
                maxLength={17}
                required
              />

              <button
                className="primary-button search-button"
                type="submit"
                disabled={deliveryLoading}
              >
                {deliveryLoading
                  ? "Searching..."
                  : "Find delivery →"}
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
                    {delivery.deliveryReference ||
                      reference.toUpperCase()}
                  </strong>
                </p>

                {delivery.shelterName && (
                  <p>Shelter: {delivery.shelterName}</p>
                )}

                {delivery.quantity != null && (
                  <p>Quantity: {delivery.quantity}</p>
                )}

                {delivery.deliveredAt && (
                  <p>
                    Delivered: {formatDate(delivery.deliveredAt)}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="closing-section">
          <div className="closing-symbol">✳</div>

          <h2>
            Warmth travels further when we work together.
          </h2>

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
