import {
  Check,
  ChevronRight,
  Focus,
  LoaderCircle,
  RefreshCw,
  ScanLine,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import type { AnalysisResult, Mode } from '../../shared/schema';
import type { Frame } from '../lib/images';
import { CompositionOverlay } from './CompositionOverlay';
export type PanelProps = {
  result: AnalysisResult | null;
  frame: Frame | null;
  busy: boolean;
  error: string;
  mode: Mode;
  onAnalyze: () => void;
  canAnalyze: boolean;
};
export function AnalysisPanel(p: PanelProps) {
  const { result: r, frame, busy, error, onAnalyze, canAnalyze } = p;
  return (
    <div className="analysis-content">
      <div className="panel-eyebrow">
        <Sparkles size={16} />
        GÓC NHÌN TỪ AI<span className="tiny-pill">GEMINI</span>
      </div>
      <h2>
        Một chút gợi ý.
        <br />
        <em>Một tấm ảnh khác.</em>
      </h2>
      {busy ? (
        <div className="analysis-wait" role="status">
          <div className="scan-orb">
            <ScanLine size={32} />
          </div>
          <h3>Đang xem bố cục…</h3>
          <p>AI đang quan sát ánh sáng, chủ thể và những chi tiết trong khung hình.</p>
          <LoaderCircle className="spin" size={18} />
        </div>
      ) : error ? (
        <div className="analysis-error" role="alert">
          <TriangleAlert size={28} />
          <h3>Thử lại một chút nhé</h3>
          <p>{error}</p>
          <button className="secondary-button" disabled={!canAnalyze} onClick={onAnalyze}>
            <RefreshCw size={16} />
            Thử lại
          </button>
        </div>
      ) : r ? (
        <>
          <div className={`assessment ${r.assessment}`}>
            <i />
            {r.assessment === 'good'
              ? 'Bố cục ổn'
              : r.assessment === 'improve'
                ? 'Có thể chỉnh thêm'
                : 'Cần ảnh rõ hơn'}
          </div>
          <p className="analysis-summary">{r.summary}</p>
          {r.primaryTip && (
            <div className="main-tip">
              <Sparkles size={23} />
              <div>
                <small>
                  {r.primaryTip.actor === 'subject' ? 'NGƯỜI ĐƯỢC CHỤP' : 'NGƯỜI CẦM MÁY'}
                </small>
                <h3>{r.primaryTip.instruction}</h3>
                <p>{r.primaryTip.reason}</p>
              </div>
            </div>
          )}
          {frame && (
            <figure className="analyzed-frame">
              <div
                style={{
                  aspectRatio: `${frame.width}/${frame.height}`,
                  width: `min(100%, ${(260 * frame.width) / frame.height}px)`,
                }}
              >
                <img src={frame.dataUrl} alt="Khung hình đã gửi AI phân tích" />
                {r.composition && (
                  <CompositionOverlay
                    kind={r.composition.kind}
                    ratio={frame.width / frame.height}
                  />
                )}
                {r.overlay?.type === 'horizon' && (
                  <span className="horizon-marker" style={{ top: `${r.overlay.y * 100}%` }} />
                )}
                {r.overlay?.type === 'subject_target' && (
                  <span
                    className="target-marker"
                    style={{ left: `${r.overlay.x * 100}%`, top: `${r.overlay.y * 100}%` }}
                  >
                    <Focus size={28} />
                  </span>
                )}
              </div>
              <figcaption>
                {r.overlay ? 'Vị trí tham khảo trên ảnh đã phân tích' : 'Khung hình đã phân tích'}
              </figcaption>
            </figure>
          )}
          {r.extraTips.length > 0 && (
            <div className="extra-tips">
              <small>THÊM MỘT CHÚT</small>
              {r.extraTips.map((t, i) => (
                <p key={i}>
                  <ChevronRight size={15} />
                  {t}
                </p>
              ))}
            </div>
          )}
          <button className="secondary-button full" disabled={!canAnalyze} onClick={onAnalyze}>
            <RefreshCw size={16} />
            Phân tích lại
          </button>
          <p className="analysis-note">Đã chỉnh máy? Gửi khung hình mới để nhận gợi ý mới.</p>
        </>
      ) : (
        <div className="analysis-empty">
          <div className="empty-frame">
            <Focus size={40} />
            <Sparkles size={18} />
          </div>
          <h3>
            Góc đẹp bắt đầu
            <br />
            từ khung hình của bạn.
          </h3>
          <p>
            {p.mode === 'portrait'
              ? 'Căn người vào khung, rồi chạm “AI gợi ý”. Một điều chỉnh nhỏ có thể làm ảnh tự nhiên hơn.'
              : 'Tìm một cảnh bạn thích, rồi chạm “AI gợi ý” để cân bố cục và ánh sáng.'}
          </p>
          <span>
            <Check size={13} />
            Gợi ý bằng tiếng Việt
          </span>
          <span>
            <Check size={13} />
            Chủ động gửi từng ảnh
          </span>
        </div>
      )}
      <div className="panel-bottom">
        <i />
        Gợi ý tham khảo theo từng khung hình
      </div>
    </div>
  );
}
