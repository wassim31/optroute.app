import { COMMUNES } from "../lib/communes.js";

// Une grille de communes sur lesquelles on touche pour choisir / ajouter.
export default function Tiles({ isOn, onPick }) {
  return (
    <div className="tiles">
      {COMMUNES.map(([name, lat, lon]) => {
        const on = isOn(name);
        return (
          <button type="button" key={name} className={`tile ${on ? "on" : ""}`} onClick={() => onPick({ name, lat, lon, on })}>
            {on && <span className="tick">✓</span>}
            {name}
          </button>
        );
      })}
    </div>
  );
}
