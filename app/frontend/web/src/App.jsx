import { useCallback, useEffect, useState } from "react";
import { APIProvider } from "@vis.gl/react-google-maps";
import MapView from "./components/MapView.jsx";
import LocationSearch from "./components/LocationSearch.jsx";
import Tiles from "./components/Tiles.jsx";
import Stepper from "./components/Stepper.jsx";
import StopCards from "./components/StopCards.jsx";
import T from "./lib/text.js";
import { norm, COUNTRY } from "./lib/communes.js";
import RoutePanel from "./components/RoutePanel.jsx";
import Login from "./components/Login.jsx";
import { getConfig, getMe, logout, optimize } from "./lib/api.js";
import { timeToSeconds } from "./lib/time.js";

// Default values: depot in Es Senia and 4 stops around Oran (approximate coordinates).
const DEFAULT_DEPOT = { address: "Es Senia, Algeria", lat: 35.645, lon: -0.632 };
const DEFAULT_STOPS = [
  { id: "S1", address: "Hassi Ameur, Oran, Algeria", lat: 35.655, lon: -0.53, demand: "30", timeWindowStart: "09:00", timeWindowEnd: "15:00" },
  { id: "S2", address: "Hassi Bounif, Oran, Algeria", lat: 35.612, lon: -0.553, demand: "30", timeWindowStart: "09:00", timeWindowEnd: "15:00" },
  { id: "S3", address: "Belgaid, Oran, Algeria", lat: 35.705, lon: -0.564, demand: "30", timeWindowStart: "09:00", timeWindowEnd: "15:00" },
  { id: "S4", address: "Aïn El Turck, Oran, Algeria", lat: 35.745, lon: -0.766, demand: "30", timeWindowStart: "09:00", timeWindowEnd: "15:00" },
];

const FULL_DAY_WINDOW = [0, 24 * 3600];

export default function App() {
  const [config, setConfig] = useState(null);
  const [depot, setDepot] = useState(DEFAULT_DEPOT);
  const [stops, setStops] = useState(DEFAULT_STOPS);
  const [vehicleCapacity, setVehicleCapacity] = useState(70);
  const [maxVehicles, setMaxVehicles] = useState(3);
  const [shiftStart, setShiftStart] = useState("08:00");
  const [shiftEnd, setShiftEnd] = useState("16:00");
  const [view, setView] = useState("plan");
  const [step, setStep] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Valeurs appliquées automatiquement à chaque nouvel arrêt.
  const [defaults, setDefaults] = useState({ demand: "30", start: "09:00", end: "15:00" });
  const [nextStopNum, setNextStopNum] = useState(5);
  const [activeTab, setActiveTab] = useState("plan");
  const [installPrompt, setInstallPrompt] = useState(null);

  const [needLogin, setNeedLogin] = useState(false);
  const [userEmail, setUserEmail] = useState(null);

  // Vérifie la session, puis charge la configuration.
  const loadApp = useCallback(() => {
    setError("");
    getMe()
      .then((me) => {
        setUserEmail(me.email);
        setNeedLogin(false);
        return getConfig().then(setConfig);
      })
      .catch((e) => {
        if (e.status === 401) setNeedLogin(true);
        else setError(`Could not load the configuration: ${e.message}`);
      });
  }, []);

  useEffect(() => {
    loadApp();
  }, [loadApp]);

  const handleLogout = async () => {
    await logout().catch(() => {});
    setConfig(null);
    setResult(null);
    setUserEmail(null);
    setNeedLogin(true);
  };

  // Capture the browser's install prompt so we can trigger it from our own
  // button instead of relying on the browser's (often hidden) affordance.
  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const handleDepotSelected = useCallback((place) => {
    setDepot(place);
    setResult(null);
  }, []);

  const handleClearDepot = useCallback(() => {
    setDepot(null);
    setResult(null);
  }, []);

  const handleStopSelected = useCallback(
    (place) => {
      setStops((prev) => [
        ...prev,
        { id: `S${nextStopNum}`, ...place, demand: defaults.demand, timeWindowStart: defaults.start, timeWindowEnd: defaults.end },
      ]);
      setNextStopNum((n) => n + 1);
      setResult(null);
    },
    [nextStopNum, defaults]
  );

  // Applique une valeur (produits ou créneau) à tous les arrêts, et aux futurs arrêts.
  const handleAll = (patch) => {
    setDefaults((d) => ({ ...d, ...patch }));
    setStops((prev) =>
      prev.map((s) => ({
        ...s,
        ...(patch.demand !== undefined ? { demand: patch.demand } : {}),
        ...(patch.start ? { timeWindowStart: patch.start, timeWindowEnd: patch.end } : {}),
      }))
    );
    setResult(null);
  };

  const pickDepot = ({ name, lat, lon }) => {
    setDepot({ address: `${name}, ${COUNTRY}`, lat, lon });
    setResult(null);
  };

  const toggleTown = ({ name, lat, lon, on }) => {
    if (on) {
      const found = stops.find((s) => norm(s.address.split(",")[0]) === norm(name));
      if (found) handleRemoveStop(found.id);
    } else {
      handleStopSelected({ address: `${name}, ${COUNTRY}`, lat, lon });
    }
  };

  const handleRemoveStop = useCallback((id) => {
    setStops((prev) => prev.filter((s) => s.id !== id));
    setResult(null);
  }, []);

  const handleUpdateStop = useCallback((id, patch) => {
    setStops((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    setResult(null);
  }, []);

  const handleClearStops = useCallback(() => {
    setStops([]);
    setResult(null);
  }, []);

  // Every stop must have a product count (≥1) and a full delivery time window.
  const isStopComplete = (s) =>
    parseInt(s.demand, 10) >= 1 && s.timeWindowStart && s.timeWindowEnd;
  const stopsComplete = stops.every(isStopComplete);
  const totalDemand = stops.reduce((sum, s) => sum + (parseInt(s.demand, 10) || 0), 0);
  const showResult = view === "result" && result;
  const canOptimize = depot && stops.length > 0 && stopsComplete && !loading;

  // As soon as a result arrives, scroll it into view so the user sees it.
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => {
      document.getElementById("results")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => clearTimeout(t);
  }, [result]);

  const handleOptimize = async () => {
    setError("");
    setResult(null);

    if (!depot) {
      setError("Please add a starting point first.");
      return;
    }
    if (stops.length === 0) {
      setError("Please add at least one stop.");
      return;
    }
    if (!stopsComplete) {
      setError("Each stop needs a number of products (≥ 1) and a delivery time window.");
      return;
    }

    const shift = [timeToSeconds(shiftStart) ?? FULL_DAY_WINDOW[0], timeToSeconds(shiftEnd) ?? FULL_DAY_WINDOW[1]];

    const requestBody = {
      depot: { lat: depot.lat, lon: depot.lon },
      stops: stops.map((s) => {
        const time_window = [timeToSeconds(s.timeWindowStart), timeToSeconds(s.timeWindowEnd)];
        return { id: s.id, lat: s.lat, lon: s.lon, demand: parseInt(s.demand, 10), time_window };
      }),
      vehicle: { id: "v1", capacity: vehicleCapacity, shift },
      // OptRoute uses as few of these vehicles as the capacity and time constraints allow.
      max_vehicles: maxVehicles,
    };

    setLoading(true);
    try {
      const data = await optimize(requestBody);
      setResult(data);
      setView("result");
      // On mobile, stay on the Plan tab so the result is visible right away.
      setActiveTab("plan");
    } catch (e) {
      if (e.status === 401) {
        setConfig(null);
        setNeedLogin(true);
        return;
      }
      setError(e.data?.detail || e.message || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (needLogin) return <Login onSuccess={loadApp} />;

  if (!config) {
    return (
      <div className="loading">
        <span className="spinner" />
        {error || "Loading…"}
      </div>
    );
  }

  return (
    <APIProvider apiKey={config.googleMapsApiKey} libraries={["places"]}>
      <div id="layout" data-tab={activeTab}>
        <aside id="sidebar">
          <header className="app-header">
            <div className="brand-text">
              <h1>OptRoute</h1>
              <p>Smart route optimization</p>
            </div>
            {userEmail && (
              <button type="button" className="install-btn" onClick={handleLogout} title={userEmail}>
                Sign out
              </button>
            )}
            {installPrompt && (
              <button type="button" className="install-btn" onClick={handleInstall} title="Install app">
                📲 Install
              </button>
            )}
          </header>

          {showResult ? (
            <div className="sidebar-scroll">
              <button type="button" className="back-btn" onClick={() => { setView("plan"); setStep(1); }}>
                ← Edit
              </button>
              <RoutePanel result={result} stops={stops} capacity={vehicleCapacity} onShowMap={() => setActiveTab("map")} />
            </div>
          ) : (
            <>
              <nav className="steps">
                {T.steps.map((label, i) => {
                  const n = i + 1;
                  const reachable = n === 1 || (n === 2 && depot) || (n === 3 && depot && stops.length > 0 && stopsComplete);
                  return (
                    <button
                      type="button"
                      key={label}
                      disabled={!reachable}
                      className={`step-pill ${step === n ? "on" : ""} ${step > n ? "done" : ""}`}
                      onClick={() => setStep(n)}
                    >
                      <span className="step-dot">{step > n ? "✓" : n}</span>
                      {label}
                    </button>
                  );
                })}
              </nav>

              <div className="step-body">
                {step === 1 && (
                  <>
                    {depot && (
                      <div className="chip depot-chip">
                        <span className="chip-icon">🏠</span>
                        <span className="chip-text" title={depot.address}>{depot.address}</span>
                        <button className="chip-clear" onClick={handleClearDepot} aria-label="×">×</button>
                      </div>
                    )}
                    <div className="tiles-label">{T.pickTown}</div>
                    <Tiles isOn={(name) => depot && norm(depot.address.split(",")[0]) === norm(name)} onPick={pickDepot} />
                    <div className="tiles-label">{T.orSearch}</div>
                    <LocationSearch placeholder={T.depotPh} onPlaceSelected={handleDepotSelected} />
                  </>
                )}

                {step === 2 && (
                  <>
                    {(addOpen || stops.length === 0) ? (
                      <>
                        <div className="tiles-label">{T.pickTown}</div>
                        <Tiles isOn={(name) => stops.some((s) => norm(s.address.split(",")[0]) === norm(name))} onPick={toggleTown} />
                      </>
                    ) : null}
                    {stops.length > 0 && (
                      <button type="button" className="add-toggle" onClick={() => setAddOpen((o) => !o)}>
                        {addOpen ? "✓ OK" : "＋ Add a town"}
                      </button>
                    )}
                    <LocationSearch placeholder={T.stopPh} onPlaceSelected={handleStopSelected} bias={depot} />
                    {stops.length > 0 && (
                      <>
                        <div className="all-bar">
                          <span className="all-label">{T.all}</span>
                          <Stepper value={defaults.demand} min={1} step={5} onChange={(v) => handleAll({ demand: v })} label={T.itemsLbl} />
                          <div className="chips">
                            {[[T.morning, "08:00", "12:00"], [T.afternoon, "13:00", "17:00"], [T.day, "08:00", "17:00"]].map(([label, a, b]) => (
                              <button type="button" key={label} className="chip" onClick={() => handleAll({ start: a, end: b })}>{label}</button>
                            ))}
                          </div>
                        </div>
                        <div className="list-head">
                          <span>{stops.length} {T.stopsLbl}</span>
                          <button className="link-btn" onClick={handleClearStops}>{T.clear}</button>
                        </div>
                        <StopCards stops={stops} onRemove={handleRemoveStop} onUpdate={handleUpdateStop} />
                      </>
                    )}
                  </>
                )}

                {step === 3 && (
                  <>
                    <div className="big-field">
                      <div className="bf-label">{T.vehicles}</div>
                      <Stepper value={String(maxVehicles)} min={1} max={50} onChange={(v) => setMaxVehicles(Math.min(50, Math.max(1, parseInt(v, 10) || 1)))} label={T.vehicles} />
                      <div className="chips">
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <button type="button" key={n} className={`chip ${maxVehicles === n ? "solid" : ""}`} onClick={() => setMaxVehicles(n)}>{n}</button>
                        ))}
                      </div>
                    </div>
                    <div className="big-field">
                      <div className="bf-label">{T.capacity} <small>({T.items})</small></div>
                      <Stepper value={String(vehicleCapacity)} min={1} step={10} onChange={(v) => setVehicleCapacity(parseInt(v, 10) || 1)} label={T.capacity} />
                      <div className="chips">
                        {[30, 50, 70, 100].map((n) => (
                          <button type="button" key={n} className={`chip ${vehicleCapacity === n ? "solid" : ""}`} onClick={() => setVehicleCapacity(n)}>{n}</button>
                        ))}
                      </div>
                    </div>
                    <div className="big-field">
                      <div className="bf-label">{T.hours}</div>
                      <div className="time-range">
                        <input type="time" value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} />
                        <span>–</span>
                        <input type="time" value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} />
                      </div>
                    </div>
                    <div className="insight">
                      {totalDemand} {T.items} ÷ {vehicleCapacity} → <strong>{T.minimum} : {Math.max(1, Math.ceil(totalDemand / (vehicleCapacity || 1)))}</strong>
                    </div>
                  </>
                )}
              </div>

              <footer className="sidebar-footer wiz">
                {error && <div className="error-box">{error}</div>}
                <div className="nav-row">
                  {step > 1 && (
                    <button type="button" className="ghost-btn" onClick={() => setStep(step - 1)}>← {T.back}</button>
                  )}
                  {step < 3 ? (
                    <button
                      type="button"
                      className="optimize-btn"
                      onClick={() => setStep(step + 1)}
                      disabled={step === 1 ? !depot : stops.length === 0 || !stopsComplete}
                    >
                      {T.next} →
                    </button>
                  ) : (
                    <button type="button" className="optimize-btn" onClick={handleOptimize} disabled={!canOptimize}>
                      {loading ? <><span className="spinner sm" /> {T.working}</> : <>⚡ {T.go}</>}
                    </button>
                  )}
                </div>
              </footer>
            </>
          )}
        </aside>

        <div id="map">
          <MapView mapId={config.googleMapsMapId} depot={depot} stops={stops} result={result} />
        </div>

        <nav className="tab-bar">
          <button className={activeTab === "plan" ? "active" : ""} onClick={() => setActiveTab("plan")}>
            ✏️ Plan
          </button>
          <button className={activeTab === "map" ? "active" : ""} onClick={() => setActiveTab("map")}>
            🗺️ Map{result ? " ✓" : ""}
          </button>
        </nav>
      </div>
    </APIProvider>
  );
}
