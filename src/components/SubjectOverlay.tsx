import type { Entity } from '../lib/subjects';
import type { InstantAdvice, Box } from '../lib/vision';
export function SubjectOverlay({
  entities,
  selected,
  locked,
  advice,
  draft,
  showTarget,
}: {
  entities: Entity[];
  selected: Entity | null;
  locked: boolean;
  advice: InstantAdvice | null;
  draft: Box | null;
  showTarget: boolean;
}) {
  const boxStyle = (b: Box) => ({
    left: `${b.x * 100}%`,
    top: `${b.y * 100}%`,
    width: `${b.width * 100}%`,
    height: `${b.height * 100}%`,
  });
  return (
    <div className="subject-layer" aria-label="Vùng chủ thể trong khung ngắm">
      {entities
        .filter((e) => e.id !== selected?.id)
        .slice(0, 10)
        .map((e) => (
          <span
            key={e.id}
            className={`candidate-box ${e.kind === 'group' ? 'is-group' : ''}`}
            data-kind={e.kind}
            data-label={e.label}
            style={boxStyle(e.box)}
          >
            <i>{e.kind === 'group' ? e.label : ''}</i>
          </span>
        ))}
      {selected && (
        <div
          className={`selected-subject ${locked ? 'locked' : ''} ${advice?.aligned ? 'aligned' : ''}`}
          data-kind={selected.kind}
          data-label={selected.label}
          style={boxStyle(selected.box)}
        >
          <b>
            {locked ? 'Đã chọn · ' : ''}
            {selected.label}
          </b>
          <i />
          <i />
          <i />
          <i />
        </div>
      )}
      {showTarget && advice?.target && (
        <span
          className={`subject-target ${advice.aligned ? 'aligned' : ''}`}
          style={{ left: `${advice.target.x * 100}%`, top: `${advice.target.y * 100}%` }}
          aria-label="Điểm đặt chủ thể tham khảo"
        >
          <i />
          <i />
        </span>
      )}
      {draft && <span className="region-draft" style={boxStyle(draft)} />}
    </div>
  );
}
