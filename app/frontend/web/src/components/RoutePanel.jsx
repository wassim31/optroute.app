import { COLORS, formatETA } from "../lib/routeGeometry.js";

function formatDuration(seconds) {
  const min = Math.round(seconds / 60);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`;
}


// Explique à l'utilisateur pourquoi plus d'un véhicule est nécessaire.
function vehicleReason(result, stops, capacity) {
  const used = result.vehicles_used;
  if (used <= 1) return null;
  const total = (stops ?? []).reduce((sum, s) => sum + (parseInt(s.demand, 10) || 0), 0);
  const cap = Number(capacity) || 0;
  if (!total || !cap) return null;
  const byCapacity = Math.ceil(total / cap);
  if (byCapacity >= used) {
    return `${total} items · capacity ${capacity} → ${byCapacity} vehicles minimum`;
  }
  return `Time slots or hours require ${used} vehicles.`;
}

export default function RoutePanel({ result, stops, capacity, onShowMap }) {
  if (!result) return null;

  const reason = vehicleReason(result, stops, capacity);
  const nameById = Object.fromEntries((stops ?? []).map((s) => [s.id, s.address?.split(",")[0] ?? s.id]));

  return (
    <div className="results" id="results">
      <div className="results-banner">
        <span>✓ Ready</span>
        {onShowMap && (
          <button type="button" className="results-map-btn" onClick={onShowMap}>
            🗺️ Map
          </button>
        )}
      </div>
      {result.vehicles_available > 1 && (
        <div className="fleet-summary">
          <div className="fleet-big">
            <span className="fleet-count">{result.vehicles_used}</span>
            <span className="fleet-of">/ {result.vehicles_available}</span>
          </div>
          <div className="fleet-body">
            <div className="fleet-label">vehicle{result.vehicles_used > 1 ? "s" : ""} used</div>
            <div className="fleet-icons" aria-hidden="true">
              {Array.from({ length: result.vehicles_available }, (_, i) => (
                <svg key={i} className={i < result.vehicles_used ? "veh on" : "veh off"} viewBox="0 0 32 20" width="34" height="22">
                  <path d="M1 3h17v11H1z M18 7h7l5 4v3H18z" fill="currentColor" />
                  <circle cx="8" cy="16" r="3" fill="#fff" stroke="currentColor" strokeWidth="2" />
                  <circle cx="24" cy="16" r="3" fill="#fff" stroke="currentColor" strokeWidth="2" />
                </svg>
              ))}
            </div>
            {result.vehicles_available > result.vehicles_used && (
              <div className="fleet-free">{result.vehicles_available - result.vehicles_used} not needed</div>
            )}
          </div>
        </div>
      )}
      {reason && <div className="fleet-reason">ℹ️ {reason}</div>}
      {result.routes.map((route, routeIndex) => {
        const etaByStop = {};
        for (const eta of route.stop_etas) etaByStop[eta.stop_id] = eta;
        const km = (route.distance / 1000).toFixed(1);

        return (
          <div className="result-card" key={route.vehicle_id}>
            <h3 className="result-title">
              ✓ Optimized route{result.routes.length > 1 ? ` — Vehicle ${routeIndex + 1}` : ""}
            </h3>

            <div className="result-metrics">
              <div className="metric">
                <span className="metric-val">{km}</span>
                <span className="metric-lbl">km</span>
              </div>
              <div className="metric">
                <span className="metric-val">{formatDuration(route.duration)}</span>
                <span className="metric-lbl">duration</span>
              </div>
              <div className="metric">
                <span className="metric-val">{route.stops.length}</span>
                <span className="metric-lbl">stops</span>
              </div>
            </div>

            <ol className="result-stops">
              {route.stops.map((stopId, order) => {
                const eta = etaByStop[stopId];
                const etaStr = eta ? formatETA(eta.arrival_time) : "?";
                const color = COLORS[order % COLORS.length];

                return (
                  <li key={stopId}>
                    <span className="leg-dot" style={{ background: color }}>{order + 1}</span>
                    <span className="leg-name">{nameById[stopId] ?? stopId}</span>
                    <span className="leg-eta">{etaStr}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </div>
  );
}
