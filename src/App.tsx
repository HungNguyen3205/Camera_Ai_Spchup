import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
} from 'react';
import {
  Aperture,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  Download,
  FlipHorizontal2,
  Grid3X3,
  HelpCircle,
  ImagePlus,
  Info,
  Leaf,
  LoaderCircle,
  Maximize,
  Plus,
  RefreshCw,
  ScanLine,
  Settings2,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  UserRound,
  Mountain,
  WifiOff,
  X,
} from 'lucide-react';
import { presetOptions, type Mode, type Preset } from '../shared/schema';
import { Logo } from './components/Logo';
import { Modal } from './components/Modal';
import { AnalysisPanel } from './components/AnalysisPanel';
import { useCamera } from './hooks/useCamera';
import { useAnalysis } from './hooks/useAnalysis';
import { useLiveComposition } from './hooks/useLiveComposition';
import { useInstantVision } from './hooks/useInstantVision';
import { InstantOverlay } from './components/InstantOverlay';
import { CompositionOverlay } from './components/CompositionOverlay';
import { CompositionPicker } from './components/CompositionPicker';
import { compositions, compositionIds, type CompositionId } from '../shared/compositions';
import { ratios, type Ratio } from './lib/geometry';
import {
  analysisFrame,
  downloadPhoto,
  loadImageFile,
  sharePhoto,
  takePhoto,
  type Photo,
  type SourceImage,
} from './lib/images';
type Preferences = {
  mode: Mode;
  preset: Preset;
  ratio: Ratio;
  grid: boolean;
  facing: 'environment' | 'user';
};
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
const liveConsentGiven = () => {
  try {
    return localStorage.getItem('goc-dep-live-consent-v1') === 'yes';
  } catch {
    return false;
  }
};
const livePreference = () => {
  try {
    return liveConsentGiven() && localStorage.getItem('goc-dep-live-enabled-v1') !== 'no';
  } catch {
    return false;
  }
};
const consentGiven = () => {
  try {
    return liveConsentGiven() || localStorage.getItem('goc-dep-consent-v1') === 'yes';
  } catch {
    return false;
  }
};

export default function App() {
  const [screen, setScreen] = useState<'home' | 'camera' | 'photo'>('home'),
    [prefs, setPrefs] = useState<Preferences>({
      mode: 'auto',
      preset: 'auto',
      ratio: '3:4',
      grid: true,
      facing: 'environment',
    }),
    [source, setSource] = useState<SourceImage | null>(null),
    [photos, setPhotos] = useState<Photo[]>([]),
    [active, setActive] = useState<Photo | null>(null),
    [help, setHelp] = useState<'guide' | 'privacy' | 'install' | null>(null),
    [toast, setToast] = useState(''),
    [uploadBusy, setUploadBusy] = useState(false),
    [online, setOnline] = useState(navigator.onLine),
    [aiReady, setAiReady] = useState<boolean | null>(null),
    [aiInterval, setAiInterval] = useState(12000),
    [install, setInstall] = useState<InstallEvent | null>(null),
    [update, setUpdate] = useState<ServiceWorkerRegistration | null>(null);
  const fileInput = useRef<HTMLInputElement>(null),
    sourceRef = useRef(source),
    photoRef = useRef(photos),
    uploadVersion = useRef(0);
  sourceRef.current = source;
  photoRef.current = photos;
  const notify = useCallback((s: string) => setToast(s), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const net = () => setOnline(navigator.onLine),
      onInstall = (e: Event) => {
        e.preventDefault();
        setInstall(e as InstallEvent);
      },
      installed = () => setInstall(null),
      onUpdate = (e: Event) => setUpdate((e as CustomEvent<ServiceWorkerRegistration>).detail);
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    window.addEventListener('beforeinstallprompt', onInstall);
    window.addEventListener('appinstalled', installed);
    window.addEventListener('goc-dep-update', onUpdate);
    return () => {
      window.removeEventListener('online', net);
      window.removeEventListener('offline', net);
      window.removeEventListener('beforeinstallprompt', onInstall);
      window.removeEventListener('appinstalled', installed);
      window.removeEventListener('goc-dep-update', onUpdate);
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    if (online)
      fetch('/api/health', { signal: c.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((r) => {
          setAiReady(r.aiConfigured === true);
          setAiInterval(Math.max(12000, Number(r.autoIntervalMs) || 12000));
        })
        .catch(() => setAiReady(false));
    return () => c.abort();
  }, [online]);
  useEffect(
    () => () => {
      uploadVersion.current++;
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url);
      photoRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    },
    [],
  );
  const choose = () => fileInput.current?.click();
  const openCamera = () => {
    uploadVersion.current++;
    if (source) URL.revokeObjectURL(source.url);
    setSource(null);
    setScreen('camera');
    window.scrollTo(0, 0);
  };
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const v = ++uploadVersion.current;
    setUploadBusy(true);
    try {
      const next = await loadImageFile(file);
      if (v !== uploadVersion.current) {
        URL.revokeObjectURL(next.url);
        return;
      }
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url);
      setSource(next);
      setScreen('camera');
      window.scrollTo(0, 0);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Chưa mở được ảnh.');
    } finally {
      if (v === uploadVersion.current) setUploadBusy(false);
    }
  };
  const onPhoto = (photo: Photo) => {
    setPhotos((prev) => {
      const next = [photo, ...prev].slice(0, 4);
      prev.filter((p) => !next.includes(p)).forEach((p) => URL.revokeObjectURL(p.url));
      return next;
    });
    setActive(photo);
    setScreen('photo');
    window.scrollTo(0, 0);
  };
  const setHomeMode = (mode: Mode) =>
    setPrefs((p) => ({
      ...p,
      mode,
      preset: presetOptions[mode][0].value,
      ratio: mode === 'landscape' ? '4:3' : '3:4',
    }));
  return (
    <div
      className={`app ${screen !== 'home' ? 'app-camera' : ''} ${screen === 'camera' ? 'is-workspace' : ''}`}
    >
      <header className="site-header">
        <button
          className="brand-button"
          aria-label="Về trang chủ Góc Đẹp AI"
          onClick={() => setScreen('home')}
        >
          <Logo />
        </button>
        <nav aria-label="Điều hướng chính">
          <button className="nav-link" aria-label="Cách sử dụng" onClick={() => setHelp('guide')}>
            <HelpCircle size={16} />
            <span>Cách sử dụng</span>
          </button>
          <button
            className="nav-link nav-privacy"
            aria-label="Riêng tư của bạn"
            onClick={() => setHelp('privacy')}
          >
            <ShieldCheck size={16} />
            <span>Riêng tư của bạn</span>
          </button>
        </nav>
        <button
          className="install-button"
          aria-label="Thêm vào điện thoại"
          onClick={async () => {
            if (!install) {
              setHelp('install');
              return;
            }
            try {
              await install.prompt();
              await install.userChoice;
              setInstall(null);
            } catch {
              setHelp('install');
            }
          }}
        >
          <Smartphone size={15} />
          <span>Thêm vào điện thoại</span>
          <Plus size={14} />
        </button>
      </header>
      {!online && (
        <div className="offline-banner" role="status">
          <WifiOff size={15} />
          Đang ngoại tuyến. Camera vẫn dùng được; AI cần kết nối mạng.
        </div>
      )}
      {update && (
        <div className="offline-banner">
          Có phiên bản mới.
          <button
            className="text-button"
            onClick={() => {
              navigator.serviceWorker.addEventListener(
                'controllerchange',
                () => location.reload(),
                { once: true },
              );
              update.waiting?.postMessage('SKIP_WAITING');
            }}
          >
            Lưu ảnh rồi tải lại
            <RefreshCw size={14} />
          </button>
        </div>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={upload}
        className="sr-only"
        aria-label="Chọn ảnh JPG, PNG hoặc WebP"
        tabIndex={-1}
      />
      {screen === 'home' && (
        <main className="home-main">
          <div className="home-eyebrow">
            <i className="live-dot" />
            MỘT NGƯỜI BẠN ĐỒNG HÀNH SAU ỐNG KÍNH
          </div>
          <section className="hero">
            <div className="hero-copy">
              <span className="editorial-index">TRỢ LÝ NHIẾP ẢNH / TIẾNG VIỆT</span>
              <h1>
                Mỗi khoảnh khắc,
                <br />
                một <em>góc đẹp.</em>
                <svg viewBox="0 0 155 19" aria-hidden="true">
                  <path
                    d="M3 14c36-14 99-15 148-5M25 17c41-10 89-10 118-6"
                    stroke="currentColor"
                    strokeWidth="2"
                    fill="none"
                    strokeLinecap="round"
                  />
                </svg>
              </h1>
              <p className="hero-description">
                Bạn nhìn thấy vẻ đẹp.
                <br />
                Để AI giúp bạn tìm góc chụp.
              </p>
              <p className="hero-detail">
                Gợi ý bố cục, ánh sáng và góc máy bằng tiếng Việt.
                <br />
                Cho những tấm ảnh tự nhiên hơn, ngay từ lúc chụp.
              </p>
              <div className="mode-selector">
                {(['auto', 'portrait', 'landscape'] as Mode[]).map((m) => (
                  <button
                    key={m}
                    className={`mode-card ${prefs.mode === m ? 'selected' : ''}`}
                    aria-pressed={prefs.mode === m}
                    onClick={() => setHomeMode(m)}
                  >
                    <span className="mode-card-icon">
                      {m === 'auto' ? (
                        <Sparkles size={22} />
                      ) : m === 'portrait' ? (
                        <UserRound size={22} />
                      ) : (
                        <Mountain size={22} />
                      )}
                    </span>
                    <span>
                      <strong>
                        {m === 'auto' ? 'Tự động' : m === 'portrait' ? 'Chụp người' : 'Phong cảnh'}
                      </strong>
                      <small>
                        {m === 'auto'
                          ? 'Đưa máy lên, tìm góc đẹp'
                          : m === 'portrait'
                            ? 'Nét tự nhiên'
                            : 'Cân cảnh & ánh sáng'}
                      </small>
                    </span>
                    <i className="mode-check">{prefs.mode === m && <Check size={12} />}</i>
                  </button>
                ))}
              </div>
              <div className="hero-actions">
                <button className="primary-button" onClick={openCamera}>
                  <Camera size={19} />
                  Bắt đầu chụp
                  <ArrowRight size={18} />
                </button>
                <button className="text-button" onClick={choose} disabled={uploadBusy}>
                  <ImagePlus size={17} />
                  Chọn ảnh có sẵn
                </button>
              </div>
              <p className="hero-footnote">
                <ShieldCheck size={14} />
                Tự gợi ý bố cục. Bạn chọn khi nào bật AI trực tiếp.
              </p>
            </div>
            <div className="hero-visual">
              <div className="visual-orbit" />
              <div className="photo-card">
                <img
                  src="/images/mountain.jpg"
                  alt="Ảnh minh họa đỉnh núi giữa mây"
                  className="hero-photo"
                  fetchPriority="high"
                />
                <div className="photo-shade" />
                <span className="photo-kicker">
                  <i />
                  MỘT GÓC NHÌN MỚI
                </span>
                <div className="hero-grid">
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
                <div className="hero-focus">
                  <i />
                  <i />
                  <i />
                  <i />
                  <Aperture size={21} />
                </div>
                <div className="photo-caption">
                  <span>Vẻ đẹp luôn ở đó.</span>
                  <strong>Chỉ cần đổi góc nhìn.</strong>
                  <small>Ảnh minh họa · Unsplash</small>
                </div>
                <span className="photo-number">01 / PHONG CẢNH</span>
              </div>
              <div className="visual-note">
                <span>
                  <Sparkles size={21} />
                </span>
                <div>
                  <small>THÊM MỘT CHÚT CẢM HỨNG</small>
                  <p>
                    Một điều chỉnh nhỏ.
                    <br />
                    Cả khung hình đổi khác.
                  </p>
                </div>
                <ArrowRight size={17} />
              </div>
              <div className="portrait-stamp">
                <img src="/images/portrait.jpg" alt="Ảnh chân dung minh họa" loading="lazy" />
                <span>
                  Người & cảnh.
                  <br />
                  <strong>Đều có góc đẹp.</strong>
                </span>
              </div>
              <span className="visual-coordinate">FRAME YOUR MOMENT — MAKE IT YOURS</span>
            </div>
          </section>
          <section className="steps-strip" aria-label="Ba bước để bắt đầu">
            <div className="steps-intro">
              <ScanLine size={20} />
              <p>
                Không cần biết nhiếp ảnh.
                <br />
                <strong>Chỉ cần một chút tò mò.</strong>
              </p>
            </div>
            {[
              ['01', 'Mở camera', 'Tìm điều bạn muốn giữ lại'],
              ['02', 'Bố cục hiện ngay', 'AI tự nhận người và cảnh'],
              ['03', 'Chụp theo cách của bạn', 'Góc đẹp, khoảnh khắc thật'],
            ].map(([n, t, d]) => (
              <div key={n}>
                <span className="step-number">{n}</span>
                <p>
                  {t}
                  <small>{d}</small>
                </p>
              </div>
            ))}
          </section>
          <footer className="home-footer">
            <span>GÓC ĐẸP AI</span>
            <p>Thế giới đẹp qua góc nhìn của bạn.</p>
            <button onClick={() => setHelp('privacy')}>
              Thiết kế với sự tôn trọng riêng tư
              <ArrowRight size={13} />
            </button>
          </footer>
        </main>
      )}
      {screen === 'camera' && (
        <Workspace
          prefs={prefs}
          setPrefs={setPrefs}
          source={source}
          choose={choose}
          openCamera={openCamera}
          onBack={() => setScreen('home')}
          onPhoto={onPhoto}
          lastPhoto={photos[0]}
          onView={(p) => {
            setActive(p);
            setScreen('photo');
          }}
          online={online}
          aiReady={aiReady}
          aiInterval={aiInterval}
          notify={notify}
        />
      )}
      {screen === 'photo' && active && (
        <main className="photo-review">
          <div className="review-header">
            <button className="text-button" onClick={() => setScreen('camera')}>
              <ArrowLeft size={17} />
              Chụp tiếp
            </button>
            <span>KHOẢNH KHẮC CỦA BẠN</span>
            <small>
              {active.width} × {active.height}
            </small>
          </div>
          <div className="review-layout">
            <div className="review-image">
              <img src={active.url} alt="Ảnh vừa chụp của bạn" />
            </div>
            <div className="review-info">
              <span className="panel-eyebrow">
                <Check size={16} />
                ĐÃ CHỤP
              </span>
              <h1>
                Một góc đẹp.
                <br />
                <em>Một lần lưu giữ.</em>
              </h1>
              <p>Tấm ảnh của bạn đã sẵn sàng. Tải về để giữ lại khoảnh khắc này.</p>
              <button
                className="primary-button"
                onClick={() => {
                  downloadPhoto(active);
                  notify('Đã gửi ảnh đến trình tải xuống. Hãy kiểm tra mục Tải xuống.');
                }}
              >
                <Download size={18} />
                Tải ảnh về máy
              </button>
              <button
                className="secondary-button"
                onClick={async () => {
                  try {
                    if (!(await sharePhoto(active))) {
                      downloadPhoto(active);
                      notify('Trình duyệt chưa hỗ trợ chia sẻ trực tiếp. Ảnh được tải về máy.');
                    }
                  } catch (e) {
                    if ((e as { name?: string }).name !== 'AbortError')
                      notify('Chưa chia sẻ được ảnh. Anh/chị có thể tải ảnh về.');
                  }
                }}
              >
                <Share2 size={17} />
                Chia sẻ khoảnh khắc
              </button>
              <button className="text-button" onClick={() => setScreen('camera')}>
                <Camera size={17} />
                Chụp thêm một tấm
                <ArrowRight size={16} />
              </button>
              <p className="temporary-note">
                <Info size={15} />
                Ảnh đang được giữ tạm trên thiết bị. Hãy tải về trước khi đóng hoặc tải lại trang.
              </p>
            </div>
          </div>
        </main>
      )}
      {help && (
        <Modal
          title={
            help === 'guide'
              ? 'Góc đẹp bắt đầu từ đây'
              : help === 'privacy'
                ? 'Riêng tư, theo cách của bạn'
                : 'Mang Góc Đẹp theo bạn'
          }
          onClose={() => setHelp(null)}
        >
          <div className="prose">
            {help === 'guide' ? (
              <>
                {[
                  [
                    '01',
                    'Chọn điều bạn muốn chụp',
                    'Mở camera, cho phép truy cập. Chế độ Tự động nhận cả người và cảnh.',
                  ],
                  [
                    '02',
                    'Nhận một điều nên chỉnh',
                    'AI trên điện thoại nhận người và điểm nhấn, tự cập nhật bố cục. Không cần gửi ảnh cho Gemini để dùng phần này.',
                  ],
                  [
                    '03',
                    'Chỉnh góc rồi chụp',
                    'Giữ máy một nhịp; gợi ý tự đổi theo cảnh. Chạm một khung khác trong bộ 12 bố cục để thử.',
                  ],
                ].map(([n, t, d]) => (
                  <div className="guide-step" key={n}>
                    <span>{n}</span>
                    <div>
                      <h3>{t}</h3>
                      <p>{d}</p>
                    </div>
                  </div>
                ))}
                <p className="info-block">
                  Ánh sáng, khoảnh khắc và phong cách đều góp phần tạo nên ảnh đẹp. Hướng dẫn AI là
                  gợi ý tham khảo.
                </p>
                <button
                  className="primary-button full"
                  onClick={() => {
                    setHelp(null);
                    openCamera();
                  }}
                >
                  <Camera size={18} />
                  Thử một góc chụp
                </button>
              </>
            ) : help === 'privacy' ? (
              <>
                <p>Camera chỉ mở sau khi bạn chọn. Ứng dụng không xin quyền micro hoặc vị trí.</p>
                <p>
                  AI nhận hình trên thiết bị tải model một lần rồi xử lý ảnh ngay trong trình duyệt.
                  Ảnh của phần nhận hình này không gửi đến Google hoặc máy chủ ứng dụng.
                </p>
                <p>
                  Khi bật AI trực tiếp, ảnh khung ngắm được tự gửi định kỳ đến Gemini lúc máy ổn
                  định (mặc định không nhanh hơn 12 giây/lần, có bỏ qua cảnh không đổi). Ảnh chọn từ
                  máy chỉ gửi khi bấm AI gợi ý. Bạn có thể tạm dừng AI bất cứ lúc nào. Máy chủ ứng
                  dụng không lưu ảnh hoặc ghi nội dung ảnh vào log. Việc Google xử lý dữ liệu phụ
                  thuộc điều khoản và gói API được dùng.
                </p>
                <p>
                  Ảnh chụp giữ tạm trên thiết bị đến khi tải/chia sẻ. Đóng trang có thể mất ảnh chưa
                  tải. Không có tài khoản hoặc kho ảnh đám mây.
                </p>
                <p>Trình duyệt ghi nhớ lựa chọn đồng ý gửi ảnh; bạn có thể xóa lựa chọn này.</p>
                <button
                  className="secondary-button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('goc-dep-consent-v1');
                      localStorage.removeItem('goc-dep-live-consent-v1');
                      localStorage.removeItem('goc-dep-live-enabled-v1');
                    } catch {}
                    notify('Lần phân tích tiếp theo sẽ hỏi lại quyền gửi ảnh.');
                    setScreen('home');
                    setHelp(null);
                  }}
                >
                  Hỏi lại trước lần gửi ảnh tiếp theo
                </button>
              </>
            ) : (
              <>
                <div className="install-illustration">
                  <Logo compact />
                  <Plus />
                  <Smartphone size={44} />
                </div>
                <p>
                  Trong Chrome Android, mở menu <strong>⋮</strong>, chọn{' '}
                  <strong>Thêm vào màn hình chính</strong> hoặc <strong>Cài đặt ứng dụng</strong>{' '}
                  nếu có.
                </p>
                <p>Camera cần đường link HTTPS. Gợi ý AI cần kết nối mạng.</p>
                <button className="primary-button full" onClick={() => setHelp(null)}>
                  Đã hiểu
                  <Check size={17} />
                </button>
              </>
            )}
          </div>
        </Modal>
      )}
      {uploadBusy && (
        <div className="toast upload-indicator">
          <LoaderCircle className="spin" size={18} />
          Đang mở ảnh…
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Info size={17} />
          <span>{toast}</span>
          <button aria-label="Đóng thông báo" onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

type WorkspaceProps = {
  prefs: Preferences;
  setPrefs: (p: Preferences) => void;
  source: SourceImage | null;
  choose: () => void;
  openCamera: () => void;
  onBack: () => void;
  onPhoto: (p: Photo) => void;
  lastPhoto?: Photo;
  onView: (p: Photo) => void;
  online: boolean;
  aiReady: boolean | null;
  aiInterval: number;
  notify: (s: string) => void;
};
function Workspace({
  prefs: p,
  setPrefs,
  source,
  choose,
  openCamera,
  onBack,
  onPhoto,
  lastPhoto,
  onView,
  online,
  aiReady,
  aiInterval,
  notify,
}: WorkspaceProps) {
  const [sheet, setSheet] = useState(false),
    [settings, setSettings] = useState(false),
    [consent, setConsent] = useState<'manual' | 'live' | null>(null),
    [liveEnabled, setLiveEnabled] = useState(livePreference),
    [gallery, setGallery] = useState(false),
    [pinned, setPinned] = useState<CompositionId | null>(null),
    [flipped, setFlipped] = useState(false),
    [shooting, setShooting] = useState(false),
    [flash, setFlash] = useState(false);
  const operation = useRef(0),
    ai = useAnalysis(),
    camera = useCamera(p.facing, !source, ai.reset);
  const canCapture = !!source || camera.status === 'ready',
    canAnalyze = canCapture && online && !shooting && !ai.busy;
  const live = useLiveComposition({
    videoRef: camera.videoRef,
    source,
    ready: canCapture,
    ratio: p.ratio,
    mirror: camera.mirror,
    enabled: liveEnabled,
    online,
    configured: aiReady,
    interval: aiInterval,
    paused: shooting || settings || gallery || !!consent,
    ai,
  });
  const instant = useInstantVision({
    videoRef: camera.videoRef,
    source,
    ready: canCapture,
    ratio: p.ratio,
    mirror: camera.mirror,
    paused: shooting || settings || gallery || !!consent,
  });
  const currentResult = source ? ai.result : live.cloudResult;
  const suggested =
    (source ? currentResult?.composition?.kind : undefined) ??
    instant.advice?.kind ??
    live.sample?.suggested ??
    'thirds';
  const selected = pinned ?? suggested;
  const alternatives = [
    ...new Set([
      ...(currentResult?.composition ? [currentResult.composition.kind] : []),
      ...(instant.advice?.alternatives ?? (['thirds', 'diagonal', 'frame'] as CompositionId[])),
      ...(currentResult?.composition?.alternatives ?? []),
    ]),
  ];
  const liveInstruction = pinned
    ? compositions[selected].tip
    : source && currentResult
      ? (currentResult.primaryTip?.instruction ?? currentResult.summary)
      : (instant.advice?.instruction ??
        live.sample?.instruction ??
        'Hướng máy vào cảnh bạn muốn chụp.');
  const liveReason = pinned
    ? compositions[selected].tip
    : source && currentResult?.composition
      ? currentResult.composition.reason
      : (instant.advice?.reason ?? live.sample?.reason ?? compositions[selected].tip);
  const liveStatus = source
    ? 'BỐ CỤC CHO ẢNH ĐÃ CHỌN'
    : instant.status === 'loading'
      ? 'ĐANG TẢI AI TRÊN MÁY'
      : instant.status === 'fallback'
        ? 'GỢI Ý NHANH THEO ĐƯỜNG NÉT'
        : instant.advice?.scene === 'people'
          ? 'AI TRÊN MÁY · NGƯỜI'
          : instant.advice?.scene === 'objects'
            ? 'AI TRÊN MÁY · ĐIỂM NHẤN'
            : 'BỐ CỤC TRỰC TIẾP · THEO CẢNH';
  const toggleLive = () => {
    if (liveEnabled) {
      setLiveEnabled(false);
      ai.reset();
      try {
        localStorage.setItem('goc-dep-live-enabled-v1', 'no');
      } catch {}
    } else if (liveConsentGiven()) {
      setLiveEnabled(true);
      try {
        localStorage.setItem('goc-dep-live-enabled-v1', 'yes');
      } catch {}
    } else setConsent('live');
  };
  useEffect(() => {
    operation.current++;
    ai.reset();
    setSheet(false);
    setShooting(false);
    setFlash(false);
  }, [source?.url, p.mode, p.preset, p.ratio, p.facing, ai.reset]);
  useEffect(
    () => () => {
      operation.current++;
    },
    [],
  );
  const run = () => {
    if (!canAnalyze) return;
    try {
      const drawable = source?.image ?? camera.videoRef.current;
      if (!drawable) return;
      void ai.analyze(
        analysisFrame(drawable, p.ratio, source ? false : camera.mirror),
        p.mode,
        p.preset,
      );
      if (matchMedia('(max-width:1000px)').matches) setSheet(true);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Chưa lấy được khung hình.');
    }
  };
  const request = () => {
    if (!canAnalyze) return;
    if (!consentGiven()) {
      setConsent('manual');
      return;
    }
    run();
  };
  const capture = async () => {
    if (!canCapture || shooting) return;
    const token = ++operation.current;
    setShooting(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 160);
    try {
      const drawable = source?.image ?? camera.videoRef.current;
      if (!drawable) return;
      const photo = await takePhoto(
        drawable,
        p.ratio,
        source ? false : camera.mirror,
        source ? undefined : camera.streamRef.current?.getVideoTracks()[0],
      );
      if (token !== operation.current) {
        URL.revokeObjectURL(photo.url);
        return;
      }
      onPhoto(photo);
    } catch (e) {
      if (token === operation.current)
        notify(e instanceof Error ? e.message : 'Chưa chụp được ảnh.');
    } finally {
      if (token === operation.current) setShooting(false);
    }
  };
  const modeChange = (mode: Mode) => {
    if (p.mode !== mode) setPrefs({ ...p, mode, preset: presetOptions[mode][0].value });
  };
  const panel = { ...ai, mode: p.mode, onAnalyze: request, canAnalyze };
  const coachPanel = (
    <div className="live-coach-panel">
      <span className="panel-eyebrow">
        <Sparkles size={16} /> {source ? 'BỐ CỤC THAM KHẢO' : 'BẠN CỨ ĐƯA MÁY LÊN'}
      </span>
      <h2>{compositions[selected].name}</h2>
      <div className="coach-preview">
        <CompositionOverlay kind={selected} ratio={ratios[p.ratio]} flipped={flipped} preview />
      </div>
      <p className="coach-instruction">{liveInstruction}</p>
      <p>{liveReason}</p>
      <button className="secondary-button full" onClick={() => setGallery(true)}>
        <Grid3X3 size={17} /> Khám phá 12 bố cục
      </button>
      {!source && live.cloudResult && (
        <div className="cloud-insight" role="status">
          <small>GEMINI BỔ SUNG</small>
          <p>{live.cloudResult.primaryTip?.instruction ?? live.cloudResult.summary}</p>
          {live.cloudResult.composition && (
            <button
              className="text-button"
              onClick={() => setPinned(live.cloudResult!.composition!.kind)}
            >
              Thử {compositions[live.cloudResult.composition.kind].name}
              <ArrowRight size={13} />
            </button>
          )}
        </div>
      )}
      {instant.status === 'fallback' && (
        <p className="coach-error">
          Chưa tải được AI trên thiết bị. Các đường căn ảnh vẫn dùng được.{' '}
          <button className="text-button" onClick={instant.retry}>
            Thử tải lại AI
          </button>
        </p>
      )}
      {ai.error && (
        <p className="coach-error" role="status">
          {ai.error} {live.phase === 'cooldown' ? `Tự thử lại sau ${live.remaining} giây.` : ''}
        </p>
      )}
      <div className="coach-status">
        <i className="live-dot" />
        {liveStatus}
      </div>
      <small>
        Đường hướng dẫn giúp bạn căn ảnh. Bạn có thể thử nhiều bố cục cho cùng một cảnh.
      </small>
    </div>
  );
  return (
    <main
      className="workspace live-workspace"
      data-vision-state={instant.status}
      data-inference-ms={instant.latency ?? undefined}
    >
      <div className="workspace-heading">
        <button className="text-button" onClick={onBack}>
          <ArrowLeft size={17} />
          Trang chủ
        </button>
        <div>
          <i className={`connection-dot ${instant.status === 'ready' ? 'connected' : ''}`} />
          {instant.status === 'ready'
            ? 'AI trên máy đã sẵn sàng'
            : instant.status === 'loading'
              ? 'Đang tải AI trên máy'
              : 'Đường căn bố cục'}
        </div>
        <span>CHỤP THEO CÁCH CỦA BẠN</span>
      </div>
      <div className="camera-layout">
        <aside className="camera-sidebar">
          <span className="small-label">CẢ NGƯỜI & CẢNH, TỰ ĐỘNG</span>
          <div className="workspace-modes">
            <button
              className={p.mode === 'auto' ? 'active' : ''}
              aria-pressed={p.mode === 'auto'}
              onClick={() => modeChange('auto')}
            >
              <Sparkles size={19} />
              Tự động
              <ChevronDown size={14} />
            </button>
            <button
              className={p.mode === 'portrait' ? 'active' : ''}
              aria-pressed={p.mode === 'portrait'}
              onClick={() => modeChange('portrait')}
            >
              <UserRound size={19} />
              Người
              <ChevronDown size={14} />
            </button>
            <button
              className={p.mode === 'landscape' ? 'active' : ''}
              aria-pressed={p.mode === 'landscape'}
              onClick={() => modeChange('landscape')}
            >
              <Mountain size={20} />
              Phong cảnh
              <ChevronDown size={14} />
            </button>
          </div>
          <label className={`mobile-preset ${p.mode === 'auto' ? 'auto-preset' : ''}`}>
            <span className="sr-only">Kiểu ảnh</span>
            <select
              value={p.preset}
              onChange={(e) => setPrefs({ ...p, preset: e.target.value as Preset })}
            >
              {presetOptions[p.mode].map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          <div className="preset-list" aria-label="Kiểu ảnh">
            {presetOptions[p.mode].map((o) => (
              <button
                key={o.value}
                className={o.value === p.preset ? 'active' : ''}
                aria-pressed={o.value === p.preset}
                onClick={() => setPrefs({ ...p, preset: o.value })}
              >
                {o.label}
                {o.value === p.preset && <i />}
              </button>
            ))}
          </div>
          <div className="sidebar-note">
            <Leaf size={20} />
            <h3>Cứ tự nhiên thôi.</h3>
            <p>Đôi khi chỉ cần một bước lùi, cả câu chuyện sẽ hiện ra.</p>
          </div>
          <button className="text-button sidebar-upload" onClick={choose}>
            <Upload size={16} />
            Chọn ảnh có sẵn
          </button>
        </aside>
        <section className="camera-center" aria-label="Khung ngắm camera">
          <div className="camera-toolbar">
            <span>
              <i className={canCapture ? 'live-dot' : 'idle-dot'} />
              {source ? 'ẢNH TỪ THIẾT BỊ' : 'KHUNG NGẮM'}
            </span>
            <div>
              <button
                className={`icon-button ${p.grid ? 'is-on' : ''}`}
                onClick={() => setPrefs({ ...p, grid: !p.grid })}
                aria-label={p.grid ? 'Tắt lưới bố cục' : 'Bật lưới bố cục'}
                aria-pressed={p.grid}
              >
                <Grid3X3 size={18} />
              </button>
              <button
                className="ratio-button"
                onClick={() => setSettings(true)}
                aria-label={`Đổi tỷ lệ ảnh, hiện tại ${p.ratio}`}
              >
                {p.ratio}
              </button>
              <button
                className="icon-button"
                onClick={() => setSettings(true)}
                aria-label="Tùy chọn chụp"
              >
                <Settings2 size={18} />
              </button>
            </div>
          </div>
          <div
            className="viewfinder-wrap"
            style={{ '--frame-ratio': ratios[p.ratio] } as CSSProperties}
          >
            <div className="viewfinder" style={{ aspectRatio: ratios[p.ratio] }}>
              <video
                ref={camera.videoRef}
                autoPlay
                muted
                playsInline
                className={`${source ? 'hidden-video' : ''} ${camera.mirror ? 'mirrored' : ''}`}
                aria-label="Hình ảnh camera trực tiếp"
              />
              {source && (
                <img
                  className="source-image"
                  src={source.url}
                  alt="Ảnh đã chọn để căn khung và phân tích"
                />
              )}
              {!source && camera.status !== 'ready' && (
                <div className="camera-placeholder">
                  <div className="placeholder-mountains" />
                  {camera.status === 'requesting' && (
                    <span className="placeholder-focus">
                      <Camera size={30} />
                    </span>
                  )}
                  <h2>
                    {camera.status === 'requesting'
                      ? 'Đang mở một góc nhìn…'
                      : camera.status === 'paused'
                        ? 'Tiếp tục khoảnh khắc nhé'
                        : 'Mở camera, tìm góc đẹp'}
                  </h2>
                  <p>
                    {camera.status === 'requesting'
                      ? 'Hãy cho phép truy cập camera khi trình duyệt hỏi.'
                      : camera.status === 'paused'
                        ? 'Camera đã tạm dừng khi bạn rời ứng dụng.'
                        : camera.error}
                  </p>
                  {camera.status === 'requesting' ? (
                    <LoaderCircle className="spin" size={21} />
                  ) : (
                    <>
                      <button className="secondary-button" onClick={() => void camera.open()}>
                        <RefreshCw size={16} />
                        {camera.status === 'paused' ? 'Mở lại camera' : 'Thử mở camera'}
                      </button>
                      <button className="text-button" onClick={choose}>
                        <ImagePlus size={16} />
                        Chọn ảnh có sẵn
                      </button>
                    </>
                  )}
                </div>
              )}
              {canCapture && p.grid && (
                <CompositionOverlay kind={selected} ratio={ratios[p.ratio]} flipped={flipped} />
              )}
              {canCapture && (
                <span className="live-frame-badge">
                  <i className="live-dot" />
                  {pinned
                    ? 'TỰ CHỌN'
                    : instant.advice?.subject
                      ? 'AI TRÊN MÁY'
                      : 'THỬ BỐ CỤC'} · {compositions[selected].name}
                </span>
              )}
              {canCapture && p.grid && instant.advice && (
                <InstantOverlay advice={instant.advice} showTarget={!pinned} />
              )}
              <div className="frame-corners" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </div>
              {canCapture && (
                <span className="frame-source-label">
                  {source ? 'Ảnh đã chọn' : p.facing === 'user' ? 'Camera trước' : 'Camera sau'}
                </span>
              )}
              {flash && <div className="shutter-flash" />}
            </div>
          </div>
          <CompositionPicker
            selected={selected}
            suggestions={[suggested, ...alternatives]}
            pinned={!!pinned}
            onSelect={setPinned}
            onAuto={() => setPinned(null)}
            onGallery={() => setGallery(true)}
            flipped={flipped}
            onFlip={() => {
              setFlipped((v) => !v);
              setPinned(selected);
            }}
          />
          <button
            className={`mobile-tip ${ai.error ? 'has-error' : ''}`}
            onClick={() => setSheet(true)}
            aria-label="Mở bảng gợi ý AI"
          >
            {ai.busy ? <LoaderCircle className="spin" size={18} /> : <Sparkles size={18} />}
            <span>
              <small>{liveStatus}</small>
              <strong>{liveInstruction}</strong>
            </span>
            <ChevronDown size={16} />
          </button>
          <div className="capture-controls">
            <div className="capture-side">
              <button
                className="gallery-button"
                onClick={() => (lastPhoto ? onView(lastPhoto) : choose())}
                aria-label={lastPhoto ? 'Xem ảnh vừa chụp' : 'Chọn ảnh từ thiết bị'}
              >
                {lastPhoto ? <img src={lastPhoto.url} alt="" /> : <ImagePlus size={22} />}
              </button>
              <small>{lastPhoto ? 'Ảnh vừa chụp' : 'Chọn ảnh'}</small>
            </div>
            <button
              className="shutter-button"
              disabled={!canCapture || shooting}
              onClick={() => void capture()}
              aria-label="Chụp ảnh"
            >
              {shooting ? <LoaderCircle className="spin" size={25} /> : <span />}
            </button>
            <div className="capture-side">
              <button
                className="flip-button"
                disabled={shooting}
                onClick={() =>
                  source
                    ? openCamera()
                    : setPrefs({ ...p, facing: p.facing === 'user' ? 'environment' : 'user' })
                }
                aria-label={source ? 'Chuyển sang camera trực tiếp' : 'Đổi camera trước hoặc sau'}
              >
                {source ? <Camera size={22} /> : <FlipHorizontal2 size={22} />}
              </button>
              <small>{source ? 'Camera' : 'Đổi camera'}</small>
            </div>
          </div>
          {source ? (
            <button
              className="primary-button analyze-button"
              disabled={!canAnalyze}
              onClick={request}
            >
              {ai.busy ? <LoaderCircle className="spin" size={19} /> : <Sparkles size={19} />}
              {ai.busy ? 'Đang xem bố cục…' : ai.result ? 'Phân tích lại' : 'AI gợi ý'}
              <ArrowRight size={17} />
            </button>
          ) : (
            <button
              className={`primary-button analyze-button live-toggle ${liveEnabled ? 'live-active' : ''}`}
              aria-pressed={liveEnabled}
              disabled={!canCapture || !online || aiReady === false}
              onClick={toggleLive}
            >
              <Sparkles size={18} />
              {liveEnabled ? 'Gemini bổ sung đang bật' : 'Bật Gemini bổ sung'}
              <span className={`toggle ${liveEnabled ? 'on' : ''}`} />
            </button>
          )}
          <p className="capture-note">
            <ShieldCheck size={12} />
            {source
              ? 'Chỉ gửi ảnh khi bạn chạm AI gợi ý.'
              : liveEnabled && online && aiReady
                ? 'Bố cục chạy trên máy; Gemini bổ sung tự động khi được bật.'
                : instant.status === 'loading'
                  ? 'Đang tải bộ nhận hình lần đầu. Sau đó chạy ngay trên máy.'
                  : 'AI nhận hình trên máy, không gửi ảnh khi Gemini đang tắt.'}
          </p>
        </section>
        <aside className="desktop-analysis">
          {source ? <AnalysisPanel {...panel} /> : coachPanel}
        </aside>
      </div>
      {sheet && (
        <Modal
          title="Gợi ý cho khung hình"
          className="analysis-sheet"
          onClose={() => setSheet(false)}
        >
          {source ? <AnalysisPanel {...panel} /> : coachPanel}
        </Modal>
      )}
      {gallery && (
        <Modal
          title="Một cảnh, nhiều góc đẹp"
          className="composition-gallery-modal"
          onClose={() => setGallery(false)}
        >
          <p className="gallery-intro">
            Chọn khung để thử ngay trên camera. Đây là đường căn bố cục, không cần ép cảnh khớp hoàn
            toàn.
          </p>
          <div className="composition-gallery">
            {compositionIds.map((id) => (
              <button
                key={id}
                aria-pressed={selected === id}
                className={selected === id ? 'selected' : ''}
                onClick={() => {
                  setPinned(id);
                  setGallery(false);
                }}
              >
                <div>
                  <CompositionOverlay kind={id} preview />
                </div>
                <strong>{compositions[id].name}</strong>
              </button>
            ))}
          </div>
          <button
            className="secondary-button full"
            onClick={() => {
              setPinned(null);
              setGallery(false);
            }}
          >
            Để ứng dụng tự gợi ý<Sparkles size={16} />
          </button>
        </Modal>
      )}
      {settings && (
        <Modal title="Khung hình của bạn" onClose={() => setSettings(false)}>
          <div className="prose">
            <p>Chọn tỷ lệ để ảnh nhìn thấy, ảnh AI phân tích và ảnh tải về khớp cùng một khung.</p>
            <div className="ratio-options">
              {(Object.keys(ratios) as Ratio[]).map((r) => (
                <button
                  key={r}
                  className={p.ratio === r ? 'active' : ''}
                  aria-pressed={p.ratio === r}
                  onClick={() => setPrefs({ ...p, ratio: r })}
                >
                  <Maximize size={20} />
                  {r}
                </button>
              ))}
            </div>
            <button
              className="setting-toggle"
              onClick={() => setPrefs({ ...p, grid: !p.grid })}
              aria-pressed={p.grid}
            >
              <span>
                <Grid3X3 size={18} />
                Lưới bố cục
              </span>
              <i className={`toggle ${p.grid ? 'on' : ''}`} />
            </button>
            <p className="info-block">
              Khả năng chụp và độ phân giải phụ thuộc camera, trình duyệt. Ảnh xuất không có lưới
              hay chữ hướng dẫn.
            </p>
            <button className="primary-button full" onClick={() => setSettings(false)}>
              Tiếp tục chụp
              <Check size={17} />
            </button>
          </div>
        </Modal>
      )}
      {consent && (
        <Modal
          title={consent === 'live' ? 'Thêm nhận xét từ Gemini?' : 'Cho AI nhìn khung hình này?'}
          onClose={() => setConsent(null)}
        >
          <div className="prose">
            <div className="consent-icon">
              <ShieldCheck size={32} />
            </div>
            <p>
              {consent === 'live' ? (
                <>
                  Phần nhận người và căn bố cục đã chạy trực tiếp trên máy. Gemini có thể bổ sung
                  nhận xét chi tiết khi bạn giữ máy ổn định. Một ảnh khung ngắm được gửi định kỳ đến{' '}
                  <strong>Google Gemini</strong>, mặc định không nhanh hơn 12 giây/lần và bỏ qua khi
                  cảnh không đổi.
                </>
              ) : (
                <>
                  Một ảnh của khung hình hiện tại sẽ được gửi đến <strong>Google Gemini</strong> để
                  gợi ý bố cục.
                </>
              )}
            </p>
            <p>
              Máy chủ ứng dụng không lưu ảnh. Việc xử lý dữ liệu của Gemini phụ thuộc điều khoản
              Google và gói API đang dùng; gửi ảnh có thể dùng quota hoặc phát sinh phí theo gói.
            </p>
            <p>
              {consent === 'live'
                ? 'Bạn có thể tạm dừng bất cứ lúc nào. Ứng dụng dừng gửi khi rời trang hoặc tắt camera. Các đường bố cục vẫn dùng được khi không bật AI.'
                : 'Ảnh chọn từ thiết bị chỉ gửi khi bạn bấm AI gợi ý.'}
            </p>
            <button
              className="primary-button full"
              onClick={() => {
                try {
                  localStorage.setItem(
                    consent === 'live' ? 'goc-dep-live-consent-v1' : 'goc-dep-consent-v1',
                    'yes',
                  );
                } catch {}
                if (consent === 'live') {
                  setLiveEnabled(true);
                  try {
                    localStorage.setItem('goc-dep-live-enabled-v1', 'yes');
                  } catch {}
                } else run();
                setConsent(null);
              }}
            >
              <Sparkles size={18} />
              {consent === 'live' ? 'Đồng ý, bật Gemini bổ sung' : 'Đồng ý, phân tích ảnh'}
            </button>
            <button className="text-button full" onClick={() => setConsent(null)}>
              Để sau, tôi tự chụp
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
