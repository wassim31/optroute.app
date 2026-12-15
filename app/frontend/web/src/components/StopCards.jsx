import Stepper from "./Stepper.jsx";
import T from "../lib/text.js";

const PRESETS = [[T.morning, "08:00", "12:00"], [T.afternoon, "13:00", "17:00"], [T.day, "08:00", "17:00"]];

export default function StopCards({ stops, onRemove, onUpdate }) {
  return (
    <ul className="scards">
      {stops.map((stop, i) => (
        <li key={stop.id} className="scard">
          <div className="scard-head">
            <span className="stop-badge">{i + 1}</span>
            <span className="stop-name" title={stop.address}>{stop.address.split(",")[0]}</span>
            <button type="button" className="icon-btn danger" onClick={() => onRemove(stop.id)} aria-label="×">×</button>
          </div>
          <div className="scard-row">
            <Stepper value={stop.demand} min={1} step={5} onChange={(v) => onUpdate(stop.id, { demand: v })} label={T.itemsLbl} />
            <span className="unit">{T.items}</span>
          </div>
          <div className="chips">
            {PRESETS.map(([label, a, b]) => (
              <button type="button" key={label} className={`chip ${stop.timeWindowStart === a && stop.timeWindowEnd === b ? "solid" : ""}`} onClick={() => onUpdate(stop.id, { timeWindowStart: a, timeWindowEnd: b })}>{label}</button>
            ))}
            <span className="times">
              <input type="time" value={stop.timeWindowStart} onChange={(e) => onUpdate(stop.id, { timeWindowStart: e.target.value })} />
              –
              <input type="time" value={stop.timeWindowEnd} onChange={(e) => onUpdate(stop.id, { timeWindowEnd: e.target.value })} />
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
