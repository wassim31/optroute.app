import { useCallback, useEffect, useState } from "react";
import { APIProvider } from "@vis.gl/react-google-maps";
import MapView from "./components/MapView.jsx";
import LocationSearch from "./components/LocationSearch.jsx";
import StopTools from "./components/StopTools.jsx";
import StopList from "./components/StopList.jsx";
import RoutePanel from "./components/RoutePanel.jsx";
import { getConfig, optimize } from "./lib/api.js";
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
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Valeurs appliquées automatiquement à chaque nouvel arrêt.
  const [defaults, setDefaults] = useState({ demand: "30", start: "09:00", end: "15:00" });
  const [nextStopNum, setNextStopNum] = useState(5);
  const [activeTab, setActiveTab] = useState("plan");
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    getConfig()
      .then(setConfig)
      .catch((e) => setError(`Failed to load config: ${e.message}`));
  }, []);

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

  const handleApplyAll = () => {
    setStops((prev) => prev.map((s) => ({ ...s, demand: defaults.demand, timeWindowStart: defaults.start, timeWindowEnd: defaults.end })));
    setResult(null);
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
      setError(e.data?.detail || e.message || "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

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
            {installPrompt && (
              <button type="button" className="install-btn" onClick={handleInstall} title="Install app">
                📲 Install
              </button>
            )}
          </header>

          {showResult ? (
            <div className="sidebar-scroll">
              <button type="button" className="back-btn" onClick={() => setView("plan")}>
                ← Edit my route
              </button>
              <RoutePanel result={result} stops={stops} capacity={vehicleCapacity} onShowMap={() => setActiveTab("map")} />
            </div>
          ) : (
            <>
              <div className="plan-view">
                <section className="mini">
                  <h2 className="mini-title"><span className="step-num">1</span> Where does the vehicle start?</h2>
                  {depot ? (
                    <div className="chip">
                      <span className="chip-icon">🏠</span>
                      <span className="chip-text" title={depot.address}>{depot.address}</span>
                      <button className="chip-clear" onClick={handleClearDepot} aria-label="Change the starting point">×</button>
                    </div>
                  ) : (
                    <LocationSearch placeholder="Search your depot…" onPlaceSelected={handleDepotSelected} />
                  )}
                </section>

                <section className="mini stops-section">
                  <h2 className="mini-title">
                    <span className="step-num">2</span> Where to deliver?
                    {stops.length > 0 && <span className="count-badge">{stops.length}</span>}
                    {stops.length > 0 && <button className="link-btn" onClick={handleClearStops}>Clear all</button>}
                  </h2>
                  <LocationSearch placeholder="Add a delivery address…" onPlaceSelected={handleStopSelected} bias={depot} />
                  <StopTools stops={stops} defaults={defaults} setDefaults={setDefaults} onApplyAll={handleApplyAll} onQuickAdd={handleStopSelected} />
                  <StopList stops={stops} onRemove={handleRemoveStop} onUpdate={handleUpdateStop} />
                </section>

                <section className="mini">
                  <h2 className="mini-title"><span className="step-num">3</span> Your fleet</h2>
                  <div className="fleet-grid">
                    <label>
                      <span>Capacity (items)</span>
                      <input type="number" min="1" value={vehicleCapacity} onChange={(e) => setVehicleCapacity(parseInt(e.target.value, 10) || 1)} />
                    </label>
                    <label>
                      <span>Vehicles</span>
                      <input type="number" min="1" max="50" value={maxVehicles} onChange={(e) => setMaxVehicles(Math.min(50, Math.max(1, parseInt(e.target.value, 10) || 1)))} />
                    </label>
                    <label className="wide">
                      <span>Working hours</span>
                      <div className="time-range small">
                        <input type="time" value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} />
                        <span>–</span>
                        <input type="time" value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} />
                      </div>
                    </label>
                  </div>
                </section>
              </div>

              <footer className="sidebar-footer">
                {stops.length > 0 && (
                  <div className="footer-summary">
                    {stops.length} stops · {totalDemand} items · {maxVehicles} vehicle(s) max
                  </div>
                )}
                {!depot && <div className="footer-hint">⚠ First choose the starting point.</div>}
                {depot && stops.length === 0 && <div className="footer-hint">⚠ Add at least one stop (tap a town).</div>}
                {stops.length > 0 && !stopsComplete && <div className="footer-hint">⚠ Enter items and time slot for each stop.</div>}
                {error && <div className="error-box">{error}</div>}
                <button type="button" className="optimize-btn" onClick={handleOptimize} disabled={!canOptimize}>
                  {loading ? (
                    <><span className="spinner sm" /> Optimizing…</>
                  ) : (
                    <>⚡ Optimize the route</>
                  )}
                </button>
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
