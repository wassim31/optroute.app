export default function Stepper({ value, onChange, min = 1, max = 9999, step = 1, label }) {
  const n = parseInt(value, 10) || 0;
  const set = (v) => onChange(String(Math.min(max, Math.max(min, v))));
  return (
    <div className="bstepper">
      <button type="button" aria-label="-" onClick={() => set(n - step)} disabled={n <= min}>−</button>
      <input type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      <button type="button" aria-label="+" onClick={() => set(n + step)} disabled={n >= max}>+</button>
    </div>
  );
}
