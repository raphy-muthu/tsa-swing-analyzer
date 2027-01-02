// "Which club did you swing?" The pros in the app all hit driver, so setup scores need to know.
import { CLUBS } from "./engine/range.js";
import { cap } from "./kit.jsx";

/** Driver, wood, iron or wedge, as one choice. club: the picked key; onChange(key). */
export function ClubPicker({ club, onChange, disabled = false }) {
  return (
    <section className="d-section">
      <h2 className="d-eyebrow">CLUB</h2>
      <div className="d-chips" role="radiogroup" aria-label="Club you swing">
        {CLUBS.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={club === c}
            className="d-chip choice"
            disabled={disabled}
            onClick={() => onChange(c)}
          >
            {cap(c)}
          </button>
        ))}
      </div>
    </section>
  );
}
