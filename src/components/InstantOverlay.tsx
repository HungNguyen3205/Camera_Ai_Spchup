import type { InstantAdvice } from '../lib/vision';
export function InstantOverlay({
  advice,
  showTarget,
}: {
  advice: InstantAdvice;
  showTarget: boolean;
}) {
  const subject = advice.subject;
  if (!subject) return null;
  const b = subject.box;
  return (
    <div
      className={`instant-overlay ${advice.aligned ? 'is-aligned' : ''}`}
      aria-label="Vị trí chủ thể nhận từ AI trên thiết bị"
      data-scene={advice.scene}
    >
      <div
        className="instant-subject"
        style={{
          left: `${b.x * 100}%`,
          top: `${b.y * 100}%`,
          width: `${b.width * 100}%`,
          height: `${b.height * 100}%`,
        }}
      >
        <span>
          {subject.kind === 'face'
            ? 'Khuôn mặt'
            : subject.kind === 'person'
              ? 'Người'
              : 'Điểm nhấn'}
        </span>
      </div>
      {showTarget && advice.target && (
        <span
          className="instant-target"
          style={{ left: `${advice.target.x * 100}%`, top: `${advice.target.y * 100}%` }}
        >
          <i />
          <i />
        </span>
      )}
      {showTarget && !advice.aligned && advice.target && advice.anchor && (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="instant-path"
          aria-hidden="true"
        >
          <path
            d={`M${advice.anchor.x * 100} ${advice.anchor.y * 100} L${advice.target.x * 100} ${advice.target.y * 100}`}
          />
        </svg>
      )}
    </div>
  );
}
