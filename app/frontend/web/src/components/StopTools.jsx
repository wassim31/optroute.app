const COMMUNES = [
  ["Es Sénia", 35.645, -0.632], ["Hassi Ameur", 35.655, -0.530], ["Hassi Bounif", 35.612, -0.553],
  ["Belgaid", 35.705, -0.564], ["Aïn El Turck", 35.745, -0.766], ["Bir El Djir", 35.722, -0.550],
  ["Sidi Chami", 35.615, -0.680], ["El Kerma", 35.625, -0.600], ["Gdyel", 35.780, -0.430],
  ["Arzew", 35.850, -0.312], ["Mers El Kébir", 35.728, -0.700], ["Misserghin", 35.610, -0.780],
  ["Oued Tlelat", 35.550, -0.450],
];

const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Outils pour saisir vite : valeurs communes à tous les arrêts + ajout en un clic.
export default function StopTools({ stops, defaults, setDefaults, onApplyAll, onQuickAdd }) {
  const present = new Set(stops.map((s) => norm(s.address.split(",")[0])));
  const available = COMMUNES.filter(([name]) => !present.has(norm(name)));

  return (
    <div className="stop-tools">
      {available.length > 0 && (
        <div className="quick-add">
          <div className="tools-label">Quick add (one tap)</div>
          <div className="chips scroll-row">
            {available.map(([name, lat, lon]) => (
              <button type="button" key={name} className="chip" onClick={() => onQuickAdd({ address: `${name}, Oran, Algeria`, lat, lon })}>
                + {name}
              </button>
            ))}
          </div>
        </div>
      )}

      <details className="bulk-bar">
        <summary>Values for all stops</summary>
        <div className="bulk-row">
          <label>
            <span>Items</span>
            <input type="number" min="1" value={defaults.demand} onChange={(e) => setDefaults({ ...defaults, demand: e.target.value })} />
          </label>
          <label>
            <span>Time slot</span>
            <div className="time-range small">
              <input type="time" value={defaults.start} onChange={(e) => setDefaults({ ...defaults, start: e.target.value })} />
              <span>–</span>
              <input type="time" value={defaults.end} onChange={(e) => setDefaults({ ...defaults, end: e.target.value })} />
            </div>
          </label>
        </div>
        <div className="bulk-actions">
          <button type="button" className="chip solid" onClick={onApplyAll} disabled={stops.length === 0}>Apply to all</button>
          <small>New stops automatically get these values.</small>
        </div>
      </details>
    </div>
  );
}
