import type { Entity } from '../lib/subjects';
import type { InstantAdvice, Box } from '../lib/vision';
// The face anchor is the midpoint of the eyes; a group uses the centre of its box instead.
const targetName = (a: InstantAdvice) =>
  a.scene === 'geometry'
    ? 'điểm nổi bật'
    : a.scene !== 'people'
      ? 'chủ thể'
      : a.subject?.kind === 'face' && a.subject.anchor?.x === a.anchor?.x
        ? 'mắt'
        : a.kind === 'cross'
          ? 'trọng tâm'
          : 'người';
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
      {showTarget && advice?.target && advice.anchor && advice.axis === 'y' && (
        <>
          {!advice.aligned && (
            <span
              className="horizon-now"
              style={{ top: `${advice.anchor.y * 100}%` }}
              aria-hidden
            />
          )}
          <span
            className={`horizon-target ${advice.aligned ? 'aligned' : ''}`}
            style={{ top: `${advice.target.y * 100}%` }}
            aria-label="Vị trí đường chân trời tham khảo"
          >
            <em>{advice.aligned ? 'Chân trời đúng chỗ' : 'Đưa chân trời về đây'}</em>
          </span>
        </>
      )}
      {showTarget && advice?.target && advice.anchor && advice.axis !== 'y' && !advice.aligned && (
        <svg className="subject-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <line
            x1={advice.anchor.x * 100}
            y1={advice.anchor.y * 100}
            x2={advice.target.x * 100}
            y2={advice.target.y * 100}
          />
        </svg>
      )}
      {showTarget && advice?.target && advice.axis !== 'y' && (
        <span
          // Re-keyed when the target jumps or locks, so the ripple plays again just then.
          key={`${advice.target.x}:${advice.target.y}:${advice.aligned}`}
          className={`subject-target ${advice.aligned ? 'aligned' : ''}`}
          style={{ left: `${advice.target.x * 100}%`, top: `${advice.target.y * 100}%` }}
          aria-label="Điểm đặt chủ thể tham khảo"
        >
          <i />
          <i />
          <em className={advice.target.y > 0.6 ? 'above' : ''}>
            {advice.aligned ? 'Đúng điểm' : `Đặt ${targetName(advice)} vào đây`}
          </em>
        </span>
      )}
      {draft && <span className="region-draft" style={boxStyle(draft)} />}
    </div>
  );
}
