import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import {
  Aperture,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  CheckCheck,
  ChevronDown,
  Download,
  Expand,
  FlipHorizontal2,
  Focus,
  Grid3X3,
  Hand,
  HelpCircle,
  ImagePlus,
  Info,
  LoaderCircle,
  Minus,
  Plus,
  RotateCw,
  RefreshCw,
  Settings2,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  UsersRound,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Logo } from './components/Logo';
import { Modal } from './components/Modal';
import { CompositionOverlay } from './components/CompositionOverlay';
import { SubjectOverlay } from './components/SubjectOverlay';
import { AnalysisPanel } from './components/AnalysisPanel';
import { compositions, compositionIds, type CompositionId } from '../shared/compositions';
import { photoPrinciples, photoSources } from '../shared/photography';
import type { AnalyzeContext } from '../shared/schema';
import { useCamera } from './hooks/useCamera';
import { useAnalysis } from './hooks/useAnalysis';
import { useInstantVision } from './hooks/useInstantVision';
import { useLiveComposition } from './hooks/useLiveComposition';
import { useSubjects } from './hooks/useSubjects';
import { useDeviceLevel } from './hooks/useDeviceLevel';
import { useSteady } from './hooks/useSteady';
import {
  adviseEntity,
  chooseEntity,
  chooseRegion,
  hitEntity,
  regionFromPoints,
} from './lib/subjects';
import { framingAdvice } from './lib/framing';
import { GuideSmoother, liveGuide, type GuideStep, type LiveGuide } from './lib/guide';
import { clampZoom, noZoom, zoomStops } from './lib/zoom';
import { createId, ratioLabels, ratios, setScreenRatio, type Ratio } from './lib/geometry';
import {
  analysisFrame,
  downloadPhoto,
  loadImageFile,
  sharePhoto,
  takePhoto,
  type Photo,
  type SourceImage,
} from './lib/images';
import type { Box } from './lib/vision';

type Sheet =
  'settings' | 'coach' | 'compositions' | 'knowledge' | 'help' | 'privacy' | 'install' | null;
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};
const liveConsent = () => stored('goc-dep-live-consent-v1') === 'yes';
const formatZoom = (v: number) => `${Number(v.toFixed(2))}×`;

export default function App() {
  const [source, setSource] = useState<SourceImage | null>(null),
    [ratio, setRatio] = useState<Ratio>('full'),
    [facing, setFacing] = useState<'environment' | 'user'>('environment'),
    [grid, setGrid] = useState(true);
  const [sheet, setSheet] = useState<Sheet>(null),
    [consent, setConsent] = useState<'live' | 'manual' | null>(null),
    [liveEnabled, setLiveEnabled] = useState(
      () => liveConsent() && stored('goc-dep-live-enabled-v1') !== 'no',
    );
  const [online, setOnline] = useState(navigator.onLine),
    [aiReady, setAiReady] = useState<boolean | null>(null),
    [aiInterval, setAiInterval] = useState(12000);
  const [photos, setPhotos] = useState<Photo[]>([]),
    [review, setReview] = useState<Photo | null>(null),
    [uploadBusy, setUploadBusy] = useState(false),
    [shooting, setShooting] = useState(false),
    [flash, setFlash] = useState(false);
  const [pinned, setPinned] = useState<CompositionId | null>(null),
    [flipped, setFlipped] = useState(false),
    [zoomOpen, setZoomOpen] = useState(false),
    [draft, setDraft] = useState<Box | null>(null),
    [toast, setToast] = useState('');
  const [viewport, setViewport] = useState({
      width: window.innerWidth,
      height: window.innerHeight,
    }),
    [install, setInstall] = useState<InstallEvent | null>(null),
    [update, setUpdate] = useState<ServiceWorkerRegistration | null>(null);
  const stageRef = useRef<HTMLDivElement>(null),
    frameRef = useRef<HTMLDivElement>(null),
    fileRef = useRef<HTMLInputElement>(null),
    nativeRef = useRef<HTMLInputElement>(null),
    uploadVersion = useRef(0),
    captureVersion = useRef(0);
  const sourceRef = useRef(source),
    photosRef = useRef(photos);
  sourceRef.current = source;
  photosRef.current = photos;
  const ai = useAnalysis();
  const camera = useCamera(facing, !source && !review, ai.reset);
  const canCapture = !review && (!!source || camera.status === 'ready');
  const aspect = ratios[ratio];
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const r = stage.getBoundingClientRect();
      setScreenRatio(r.width, r.height);
      setViewport({ width: r.width, height: r.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);
  const exactAspect = ratio === 'full' ? viewport.width / viewport.height : aspect;
  const fitWidth = Math.min(viewport.width, viewport.height * exactAspect),
    fitHeight = fitWidth / exactAspect;
  const paused = !!sheet || !!consent || shooting || camera.zoom.busy || !!review;
  const instant = useInstantVision({
    videoRef: camera.videoRef,
    source,
    ready: canCapture && !camera.zoom.busy,
    ratio,
    mirror: !source && camera.mirror,
    paused,
    contextKey: `${camera.session}:${source?.url ?? 'camera'}:${camera.zoom.value}`,
  });
  const subjectContext = `${source?.url ?? camera.session}:${facing}:${ratio}:${exactAspect.toFixed(5)}`;
  const subjects = useSubjects(instant.sight, subjectContext);
  const resolved = subjects.resolved,
    entity = resolved.entity;
  const sample = instant.sight?.sample;
  const level = useDeviceLevel(!source && canCapture && !paused);
  const lastTarget = useRef<{ x: number; y: number } | null>(null);
  const localAdvice = useMemo(() => {
    if (!sample) return null;
    const advice = adviseEntity(resolved, subjects.entities, sample, {
      pinned,
      flipped,
      aspect: exactAspect,
      previousTarget: lastTarget.current,
    });
    lastTarget.current = advice?.target ?? null;
    return advice;
  }, [sample, resolved.entity, resolved.lost, subjects.entities, pinned, flipped, exactAspect]);
  // The suggestion strip changes only when a different set has held for a moment.
  const suggestionKinds = (localAdvice?.options ?? []).slice(0, 3);
  const suggestions = useSteady(suggestionKinds, suggestionKinds.map((o) => o.kind).join('|'));
  const effectiveZoom = source ? noZoom : camera.zoom;
  const localFraming = framingAdvice(resolved, effectiveZoom);
  const subjectKey = subjects.choice?.id ?? entity?.id ?? 'auto';
  const contextTag = useMemo(
    () => createId(),
    [
      subjectKey,
      resolved.lost,
      source?.url,
      facing,
      ratio,
      exactAspect,
      camera.zoom.value,
      camera.session,
    ],
  );
  const contextRef = useRef<AnalyzeContext | null>(null);
  const memberBoxes =
    entity?.kind === 'group'
      ? subjects.entities
          .filter((e) => entity.members.includes(e.id))
          .map((e) => e.box)
          .slice(0, 10)
      : [];
  contextRef.current = {
    tag: contextTag,
    source: source ? 'image' : 'camera',
    subject: entity
      ? {
          kind: entity.kind === 'region' ? 'unknown' : entity.kind,
          count: entity.count,
          selected: !!subjects.choice,
          extent: entity.extent,
          box: entity.box,
          members: memberBoxes,
        }
      : null,
    zoom: {
      supported: effectiveZoom.supported,
      min: effectiveZoom.min,
      max: effectiveZoom.max,
      current: effectiveZoom.value,
    },
  };
  const getContext = useCallback(() => contextRef.current ?? undefined, []);
  const live = useLiveComposition({
    videoRef: camera.videoRef,
    source,
    ready: canCapture && !camera.zoom.busy,
    ratio,
    mirror: !source && camera.mirror,
    enabled: liveEnabled,
    online,
    configured: aiReady,
    interval: aiInterval,
    paused,
    ai,
    contextKey: contextTag,
    getContext,
    subjectLost: resolved.lost,
  });
  useEffect(() => {
    if (subjects.choice?.kind === 'region' && (live.sample?.motion ?? 0) > 0.16)
      subjects.invalidateRegion();
  }, [live.sample, subjects.choice, subjects.invalidateRegion]);
  // Manual camera analysis stays attached to the review sheet. Only accepted
  // live results may advise the moving viewfinder after that sheet is closed.
  const currentAi = source || sheet === 'coach' ? ai.result : live.cloudResult;
  const suggested =
    (source ? currentAi?.composition?.kind : undefined) ??
    localAdvice?.kind ??
    live.sample?.suggested ??
    'thirds';
  const selected = pinned ?? suggested;
  const quickTip = resolved.lost
    ? 'Chưa thấy chủ thể đã chọn. Mở rộng khung hoặc chạm chọn lại.'
    : pinned
      ? compositions[selected].tip
      : (localAdvice?.instruction ??
        live.sample?.instruction ??
        'Chạm vào người hoặc đồ vật để chọn điểm nhấn.');
  const entityLabel =
    entity?.kind === 'region' &&
    currentAi?.subjectAssessment &&
    currentAi.subjectAssessment.kind !== 'unclear'
      ? `Vùng chọn · ${currentAi.subjectAssessment.kind === 'group' ? `Nhóm ${currentAi.subjectAssessment.count} người` : currentAi.subjectAssessment.kind === 'person' ? 'Người' : 'Đồ vật'}`
      : resolved.lost
        ? 'Đang tìm lại chủ thể'
        : (entity?.label ?? 'Tự nhận chủ thể');
  const engineLabel =
    instant.status === 'ready'
      ? 'AI trên máy'
      : instant.status === 'loading'
        ? 'Đang tải AI lần đầu'
        : 'Gợi ý đường nét';
  const canAnalyze =
    canCapture && !camera.zoom.busy && online && aiReady !== false && !ai.busy && !resolved.lost;
  const zoomPlan = useMemo(() => {
    const f = currentAi?.framing;
    if (!f || source || resolved.lost) return localFraming;
    const factor = f.amount === 'slight' ? 1.12 : 1.25;
    const value =
      effectiveZoom.supported && ['zoom_in', 'zoom_out'].includes(f.action)
        ? clampZoom(
            effectiveZoom.value * (f.action === 'zoom_in' ? factor : 1 / factor),
            effectiveZoom,
          )
        : null;
    return {
      action:
        f.action === 'zoom_in'
          ? 'in'
          : f.action === 'zoom_out'
            ? 'out'
            : f.action === 'step_back'
              ? 'step_back'
              : f.action === 'step_closer'
                ? 'step_closer'
                : 'hold',
      text: f.instruction,
      value: value !== effectiveZoom.value ? value : null,
    } as typeof localFraming;
  }, [currentAi, source, resolved.lost, localFraming, effectiveZoom]);
  const [hintShown, setHintShown] = useState(true);
  useEffect(() => {
    // The touch hint introduces itself once per camera session, then leaves the frame.
    setHintShown(true);
    const t = setTimeout(() => setHintShown(false), 7000);
    return () => clearTimeout(t);
  }, [camera.session]);
  const smoother = useRef<GuideSmoother | null>(null);
  smoother.current ??= new GuideSmoother();
  const rawGuide = liveGuide({
    live: !source,
    lost: resolved.lost,
    advice: localAdvice,
    framing: source ? null : zoomPlan,
    sample: live.sample ?? sample,
    pinnedTip: pinned ? compositions[selected].tip : null,
    fallback: quickTip,
    level,
    rear: facing === 'environment',
  });
  const guide = smoother.current.next(
    rawGuide,
    performance.now(),
    `${subjectKey}:${source?.url ?? camera.session}:${pinned}:${facing}:${ratio}`,
  );
  const cloudTip = !source && currentAi?.primaryTip?.instruction;
  const guideDetail =
    cloudTip && (guide.tone === 'ready' || guide.tone === 'almost')
      ? `Gemini: ${cloudTip}`
      : guide.detail;
  const isReady = canCapture && guide.tone === 'ready';
  const wasReady = useRef(false);
  useEffect(() => {
    // One short tick when the frame first becomes ready, never a buzz on every update.
    if (isReady && !wasReady.current && !source) navigator.vibrate?.(12);
    wasReady.current = isReady;
  }, [isReady, source]);

  useEffect(() => {
    const net = () => setOnline(navigator.onLine),
      onInstall = (e: Event) => {
        e.preventDefault();
        setInstall(e as InstallEvent);
      },
      onUpdate = (e: Event) => setUpdate((e as CustomEvent<ServiceWorkerRegistration>).detail);
    window.addEventListener('online', net);
    window.addEventListener('offline', net);
    window.addEventListener('beforeinstallprompt', onInstall);
    window.addEventListener('goc-dep-update', onUpdate);
    return () => {
      window.removeEventListener('online', net);
      window.removeEventListener('offline', net);
      window.removeEventListener('beforeinstallprompt', onInstall);
      window.removeEventListener('goc-dep-update', onUpdate);
    };
  }, []);
  useEffect(() => {
    const c = new AbortController();
    if (online)
      fetch('/api/health', { signal: c.signal })
        .then((r) => r.json())
        .then((r) => {
          setAiReady(r.aiConfigured === true);
          setAiInterval(Math.max(12000, Number(r.autoIntervalMs) || 12000));
        })
        .catch(() => setAiReady(false));
    return () => c.abort();
  }, [online]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (camera.zoom.error) setToast(camera.zoom.error);
  }, [camera.zoom.error]);
  useEffect(() => {
    captureVersion.current++;
    ai.reset();
  }, [source?.url, ratio, exactAspect, facing, camera.session, review, ai.reset]);
  useEffect(
    () => () => {
      uploadVersion.current++;
      captureVersion.current++;
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url);
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    },
    [],
  );
  const choose = () => fileRef.current?.click();
  const openCamera = () => {
    uploadVersion.current++;
    if (source) URL.revokeObjectURL(source.url);
    setSource(null);
    setReview(null);
    setSheet(null);
    subjects.select(null);
  };
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const v = ++uploadVersion.current;
    setUploadBusy(true);
    try {
      const next = await loadImageFile(f);
      if (v !== uploadVersion.current) {
        URL.revokeObjectURL(next.url);
        return;
      }
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url);
      setSource(next);
      setReview(null);
      setSheet(null);
      subjects.select(null);
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Chưa mở được ảnh.');
    } finally {
      if (v === uploadVersion.current) setUploadBusy(false);
    }
  };
  const runAnalysis = () => {
    if (!canAnalyze) return;
    const drawable = source?.image ?? camera.videoRef.current;
    if (!drawable) return;
    try {
      void ai.analyze(
        analysisFrame(drawable, ratio, !source && camera.mirror),
        'auto',
        'auto',
        getContext(),
      );
      setSheet('coach');
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Chưa lấy được khung hình.');
    }
  };
  const requestAnalysis = () => {
    if (!canAnalyze) return;
    if (!liveConsent() && stored('goc-dep-consent-v1') !== 'yes') {
      setConsent('manual');
      return;
    }
    runAnalysis();
  };
  const toggleLive = () => {
    if (liveEnabled) {
      setLiveEnabled(false);
      remember('goc-dep-live-enabled-v1', 'no');
      ai.reset();
    } else if (liveConsent()) {
      setLiveEnabled(true);
      remember('goc-dep-live-enabled-v1', 'yes');
    } else {
      setSheet(null);
      setConsent('live');
    }
  };
  const capture = async () => {
    if (!canCapture || shooting || camera.zoom.busy) return;
    const token = ++captureVersion.current;
    setShooting(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 420);
    try {
      const drawable = source?.image ?? camera.videoRef.current;
      if (!drawable) return;
      const p = await takePhoto(
        drawable,
        ratio,
        !source && camera.mirror,
        source ? undefined : camera.streamRef.current?.getVideoTracks()[0],
      );
      if (token !== captureVersion.current) {
        URL.revokeObjectURL(p.url);
        return;
      }
      setPhotos((prev) => {
        const next = [p, ...prev].slice(0, 4);
        prev.filter((x) => !next.includes(x)).forEach((x) => URL.revokeObjectURL(x.url));
        return next;
      });
      setReview(p);
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Chưa chụp được ảnh.');
    } finally {
      if (token === captureVersion.current) setShooting(false);
    }
  };
  const setCameraZoom = (v: number) => {
    if (!canCapture || shooting || review) return;
    ai.reset();
    if (subjects.choice?.kind === 'region') subjects.invalidateRegion();
    void camera.setZoom(v);
  };
  const applyZoomPlan = () => {
    if (
      zoomPlan?.value !== null &&
      zoomPlan?.value !== undefined &&
      effectiveZoom.supported &&
      !source
    )
      setCameraZoom(zoomPlan.value);
  };
  const points = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{
    start: { x: number; y: number };
    px: { x: number; y: number };
    moved: boolean;
  } | null>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null),
    pinched = useRef(false);
  const norm = (e: { clientX: number; clientY: number }) => {
    const r = frameRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    };
  };
  const pointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!canCapture || sheet || consent || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.current.size === 1) {
      drag.current = { start: norm(e), px: { x: e.clientX, y: e.clientY }, moved: false };
      pinched.current = false;
    } else if (points.current.size === 2) {
      const [a, b] = [...points.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: camera.zoom.value };
      pinched.current = true;
      drag.current = null;
      setDraft(null);
    }
  };
  const pointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!points.current.has(e.pointerId)) return;
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.current.size === 2 && pinch.current) {
      if (camera.zoom.supported && !source) {
        const [a, b] = [...points.current.values()];
        setCameraZoom(
          (pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) /
            Math.max(1, pinch.current.distance),
        );
      }
      return;
    }
    if (
      drag.current &&
      !pinched.current &&
      Math.hypot(e.clientX - drag.current.px.x, e.clientY - drag.current.px.y) > 12
    ) {
      drag.current.moved = true;
      setDraft(regionFromPoints(drag.current.start, norm(e)));
    }
  };
  const pointerUp = (e: PointerEvent<HTMLDivElement>) => {
    points.current.delete(e.pointerId);
    if (!pinched.current && drag.current) {
      const p = norm(e);
      if (drag.current.moved)
        subjects.select(chooseRegion(regionFromPoints(drag.current.start, p)));
      else {
        const hit = hitEntity(p, subjects.entities);
        subjects.select(
          hit
            ? chooseEntity(hit)
            : chooseRegion(
                regionFromPoints({ x: p.x - 0.12, y: p.y - 0.1 }, { x: p.x + 0.12, y: p.y + 0.1 }),
              ),
        );
      }
      ai.reset();
    }
    if (!points.current.size) {
      drag.current = null;
      pinch.current = null;
      pinched.current = false;
      setDraft(null);
    }
  };
  const group = subjects.entities.find((e) => e.kind === 'group');
  const infoTitle: Record<Exclude<Sheet, null>, string> = {
    settings: 'Máy ảnh của bạn',
    coach: 'Góc nhìn cho chủ thể đã chọn',
    compositions: 'Một cảnh, nhiều góc đẹp',
    knowledge: 'Cảm hứng từ nhiếp ảnh',
    help: 'Đưa máy lên, tìm góc đẹp',
    privacy: 'Ảnh của bạn, lựa chọn của bạn',
    install: 'Mang Góc Đẹp theo bạn',
  };
  const aiPanel = { ...ai, mode: 'auto' as const, onAnalyze: requestAnalysis, canAnalyze };
  const askFullScreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setToast('Camera đã phủ khung trình duyệt. Máy chưa cho mở chế độ toàn màn hình riêng.');
    }
  };
  const principleLinks =
    currentAi?.principles
      .map((id) => photoPrinciples.find((p) => p.id === id))
      .filter((p): p is (typeof photoPrinciples)[number] => !!p) ?? [];
  return (
    <div
      className="camera-app"
      data-vision-state={instant.status}
      data-inference-ms={instant.latency ?? undefined}
      data-selected-kind={entity?.kind ?? (resolved.lost ? 'lost' : 'auto')}
    >
      <main className="camera-stage" ref={stageRef} aria-label="Máy ảnh tự động Góc Đẹp AI">
        <div
          className="viewfinder"
          ref={frameRef}
          style={{ width: fitWidth, height: fitHeight } as CSSProperties}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={() => {
            points.current.clear();
            drag.current = null;
            pinch.current = null;
            pinched.current = false;
            setDraft(null);
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <video
            ref={camera.videoRef}
            autoPlay
            muted
            playsInline
            className={`${source ? 'hidden-video' : ''} ${!source && camera.mirror ? 'mirrored' : ''}`}
            aria-label="Hình ảnh camera trực tiếp"
          />
          {source && (
            <img
              className="source-image"
              src={source.url}
              alt="Ảnh đã chọn để căn khung và phân tích"
            />
          )}
          {canCapture && grid && (
            <>
              <CompositionOverlay
                kind={selected}
                ratio={exactAspect}
                flipped={flipped}
                aligned={isReady}
              />
              <SubjectOverlay
                entities={subjects.entities}
                selected={entity}
                locked={!!subjects.choice}
                advice={localAdvice}
                draft={draft}
                showTarget={!resolved.lost}
              />
            </>
          )}
          {canCapture &&
            !paused &&
            level &&
            !level.flat &&
            Math.abs(level.roll) <= 30 &&
            (guide.step === 'level' || Math.abs(level.roll) > 2) && (
              <LevelBar roll={level.roll} active={guide.step === 'level'} />
            )}
          {canCapture && guide.nudge && !paused && (
            <span key={guide.nudge} className={`edge-nudge nudge-${guide.nudge}`} aria-hidden>
              <i />
            </span>
          )}
          {flash && <div className="shutter-flash" />}
        </div>
        {!source && camera.status !== 'ready' && !review && <div className="aurora" aria-hidden />}
        {!source && camera.status !== 'ready' && !review && (
          <div className="camera-placeholder">
            <div className="camera-symbol">
              <Aperture size={42} />
            </div>
            <span className="eyebrow">GÓC ĐẸP BẮT ĐẦU TỪ ĐÂY</span>
            <h1>
              {camera.status === 'requesting'
                ? 'Mở một góc nhìn mới.'
                : camera.status === 'paused'
                  ? 'Tiếp tục khoảnh khắc.'
                  : 'Cho camera nhìn thế giới.'}
            </h1>
            <p>
              {camera.status === 'requesting'
                ? 'Cho phép truy cập camera trong thông báo của trình duyệt.'
                : camera.status === 'paused'
                  ? 'Camera đã dừng khi bạn rời ứng dụng.'
                  : camera.error}
            </p>
            {camera.status === 'requesting' ? (
              <LoaderCircle className="spin" size={24} />
            ) : (
              <button className="primary-button" onClick={() => void camera.open()}>
                <Camera size={18} />
                {camera.status === 'paused' ? 'Mở lại camera' : 'Mở camera'}
              </button>
            )}
            <button className="text-button" onClick={choose}>
              <ImagePlus size={17} />
              Chọn ảnh có sẵn
            </button>
          </div>
        )}
      </main>
      <div className="camera-shade top" />
      <div className="camera-shade bottom" />
      <header className="camera-header">
        <button
          className="brand-button"
          aria-label="Cách sử dụng Góc Đẹp AI"
          onClick={() => setSheet('help')}
        >
          <Logo />
        </button>
        <div className={`engine-badge ${instant.status === 'ready' ? 'ready' : ''}`}>
          <i />
          {engineLabel}
          {!online && <WifiOff size={13} />}
        </div>
        <button
          className="glass-icon"
          aria-label="Tùy chọn chụp"
          onClick={() => setSheet('settings')}
        >
          <Settings2 size={20} />
        </button>
      </header>
      <div className="camera-upper">
        <div className="selection-pill">
          <Focus size={14} />
          <span>
            {subjects.choice ? 'Đã chọn · ' : ''}
            {entityLabel}
          </span>
          {subjects.choice && (
            <button
              aria-label="Bỏ chọn chủ thể"
              onClick={() => {
                subjects.select(null);
                ai.reset();
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
        {canCapture && group && entity?.kind !== 'group' && (
          <button
            className="group-chip"
            onClick={() => {
              subjects.select(chooseEntity(group));
              ai.reset();
            }}
          >
            <UsersRound size={14} />
            Cả nhóm ({group.count})
          </button>
        )}
        <div className="upper-actions">
          <button
            className={`glass-icon ${grid ? 'active' : ''}`}
            aria-label={grid ? 'Tắt lưới bố cục' : 'Bật lưới bố cục'}
            aria-pressed={grid}
            onClick={() => setGrid(!grid)}
          >
            <Grid3X3 size={18} />
          </button>
          <button
            className="ratio-chip"
            aria-label={`Đổi tỷ lệ ảnh, hiện tại ${ratioLabels[ratio]}`}
            onClick={() => setSheet('settings')}
          >
            {ratio === 'full' ? <Expand size={17} /> : ratio}
          </button>
        </div>
      </div>
      {canCapture && !subjects.choice && hintShown && (
        <p className="touch-hint">AI tự chọn chủ thể · chạm để đổi · kéo để khoanh vùng</p>
      )}
      {canCapture && subjects.choice?.kind === 'region' && (
        <p className="touch-hint stay">Vùng khoanh cố định · chọn lại nếu lia máy</p>
      )}
      {update && (
        <button
          className="update-pill"
          onClick={() => {
            navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
              once: true,
            });
            update.waiting?.postMessage('SKIP_WAITING');
          }}
        >
          <RefreshCw size={13} />
          Có bản mới · Lưu ảnh rồi tải lại
        </button>
      )}
      <div className="camera-bottom">
        {canCapture && !source && suggestions.length > 1 && (
          <div className="suggestion-strip" role="group" aria-label="Bố cục gợi ý cho cảnh này">
            {suggestions.map((o, i) => {
              const active = pinned ? pinned === o.kind : i === 0;
              return (
                <button
                  key={o.kind}
                  className={`suggestion-chip ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  title={o.reason}
                  onClick={() => {
                    // The first chip is the automatic choice; tapping it returns to auto.
                    setPinned(i === 0 || pinned === o.kind ? null : o.kind);
                    navigator.vibrate?.(8);
                  }}
                >
                  <CompositionOverlay kind={o.kind} ratio={1} preview />
                  <span>
                    {i === 0 && !pinned ? 'AI chọn · ' : ''}
                    {compositions[o.kind].short}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <div className={`coach-card tone-${guide.tone}`} data-guide-step={guide.step}>
          <button
            className="coach-main"
            aria-label="Mở bảng gợi ý AI"
            onClick={() => setSheet('coach')}
          >
            <span className="coach-icon" key={`${guide.step}-${guide.nudge}`}>
              <GuideIcon guide={guide} />
            </span>
            <span className="coach-text">
              <small>
                <GuideSteps step={guide.step} />
                {pinned
                  ? `Mẫu giữ · ${compositions[selected].name}`
                  : resolved.lost
                    ? 'Chủ thể tạm khuất'
                    : compositions[selected].name}
              </small>
              <strong key={guide.headline}>{guide.headline}</strong>
              <span className="coach-detail">{guideDetail}</span>
            </span>
          </button>
          {zoomPlan &&
            zoomPlan.value !== null &&
            effectiveZoom.supported &&
            !source &&
            canCapture && (
              <button className="coach-action" disabled={camera.zoom.busy} onClick={applyZoomPlan}>
                Thử {formatZoom(zoomPlan.value)}
                <ArrowRight size={13} />
              </button>
            )}
        </div>
        <div className="camera-tools">
          <button
            className={`composition-button ${pinned ? 'is-pinned' : ''}`}
            onClick={() => setSheet('compositions')}
          >
            <Grid3X3 size={15} />
            {pinned ? 'Đang giữ mẫu' : 'Bố cục'}
            <ChevronDown size={12} />
          </button>
          {source ? (
            <button className="zoom-chip" onClick={openCamera}>
              <Camera size={15} />
              Camera
            </button>
          ) : (
            <button
              className={`zoom-chip ${zoomOpen ? 'active' : ''}`}
              aria-label="Điều chỉnh zoom camera"
              aria-expanded={zoomOpen}
              onClick={() => setZoomOpen(!zoomOpen)}
            >
              {camera.zoom.busy ? (
                <LoaderCircle size={14} className="spin" />
              ) : (
                <ZoomIn size={14} />
              )}
              <b>{formatZoom(camera.zoom.value)}</b>
            </button>
          )}
          <button
            className={`gemini-chip ${liveEnabled ? 'on' : ''}`}
            aria-label={
              source ? 'AI gợi ý' : liveEnabled ? 'Tắt Gemini bổ sung' : 'Bật Gemini bổ sung'
            }
            disabled={source ? !canAnalyze : !online || aiReady === false}
            onClick={source ? requestAnalysis : toggleLive}
          >
            <Sparkles size={15} />
            {ai.busy ? <LoaderCircle size={13} className="spin" /> : source ? 'AI gợi ý' : 'Gemini'}
            <i />
          </button>
        </div>
        {zoomOpen && !source && (
          <div className="zoom-drawer">
            {camera.zoom.supported ? (
              <>
                <div className="zoom-stops">
                  {zoomStops(camera.zoom).map((v) => (
                    <button
                      key={v}
                      className={
                        Math.abs(v - camera.zoom.value) < camera.zoom.step / 2 ? 'active' : ''
                      }
                      onClick={() => setCameraZoom(v)}
                    >
                      {formatZoom(v)}
                    </button>
                  ))}
                </div>
                <div className="zoom-slider">
                  <button
                    aria-label="Thu nhỏ camera"
                    onClick={() => setCameraZoom(camera.zoom.value - camera.zoom.step)}
                  >
                    <Minus size={17} />
                  </button>
                  <input
                    type="range"
                    aria-label="Mức zoom camera"
                    min={camera.zoom.min}
                    max={camera.zoom.max}
                    step={camera.zoom.step}
                    value={camera.zoom.value}
                    onChange={(e) => setCameraZoom(Number(e.target.value))}
                  />
                  <button
                    aria-label="Phóng to camera"
                    onClick={() => setCameraZoom(camera.zoom.value + camera.zoom.step)}
                  >
                    <Plus size={17} />
                  </button>
                </div>
              </>
            ) : (
              <p>
                Trình duyệt chưa cho điều khiển zoom trên camera này. AI vẫn gợi ý tiến gần hoặc lùi
                xa.
              </p>
            )}
          </div>
        )}
        <div className="capture-controls">
          <div className="capture-side">
            <button
              className="gallery-button"
              aria-label={photos[0] ? 'Xem ảnh vừa chụp' : 'Chọn ảnh từ thiết bị'}
              onClick={() => (photos[0] ? setReview(photos[0]) : choose())}
            >
              {photos[0] ? (
                <img key={photos[0].url} className="pop" src={photos[0].url} alt="" />
              ) : (
                <ImagePlus size={24} />
              )}
            </button>
            <span>{photos[0] ? 'Ảnh vừa chụp' : 'Chọn ảnh'}</span>
          </div>
          <button
            className={`shutter-button ${isReady ? 'is-ready' : ''}`}
            // Whole 5% steps: the ring repaints only when the score really moves.
            style={
              { '--score': canCapture ? Math.round(guide.score * 20) / 20 : 0 } as CSSProperties
            }
            aria-label="Chụp ảnh"
            disabled={!canCapture || shooting || camera.zoom.busy}
            onClick={() => void capture()}
          >
            {shooting ? <LoaderCircle className="spin" size={26} /> : <span />}
          </button>
          <div className="capture-side">
            <button
              className="flip-button"
              aria-label={source ? 'Chuyển sang camera trực tiếp' : 'Đổi camera trước hoặc sau'}
              disabled={shooting}
              onClick={() => {
                if (source) openCamera();
                else setFacing(facing === 'user' ? 'environment' : 'user');
              }}
            >
              <FlipHorizontal2 size={25} />
            </button>
            <span>{source ? 'Camera' : 'Đổi camera'}</span>
          </div>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        className="sr-only"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Chọn ảnh JPG, PNG hoặc WebP"
        onChange={upload}
      />
      <input
        ref={nativeRef}
        type="file"
        className="sr-only"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        aria-label="Chụp ảnh bằng camera gốc"
        onChange={upload}
      />
      {sheet && (
        <Modal
          title={infoTitle[sheet]}
          className={
            sheet === 'compositions'
              ? 'composition-gallery-modal'
              : sheet === 'coach'
                ? 'analysis-sheet'
                : ''
          }
          onClose={() => setSheet(null)}
        >
          <div className="sheet-body">
            {sheet === 'settings' && (
              <>
                <p className="muted">
                  Camera luôn tự nhận chủ thể. Các khả năng zoom và độ phân giải phụ thuộc thiết bị.
                </p>
                <h3>Khung ảnh</h3>
                <div className="ratio-options">
                  {(Object.keys(ratios) as Ratio[]).map((r) => (
                    <button
                      key={r}
                      className={ratio === r ? 'active' : ''}
                      aria-pressed={ratio === r}
                      onClick={() => setRatio(r)}
                    >
                      {ratioLabels[r]}
                    </button>
                  ))}
                </div>
                <button
                  className="setting-toggle"
                  aria-pressed={grid}
                  onClick={() => setGrid(!grid)}
                >
                  <span>
                    <Grid3X3 size={17} />
                    Đường căn & vùng chủ thể
                  </span>
                  <i className={`toggle ${grid ? 'on' : ''}`} />
                </button>
                <button
                  className="setting-toggle"
                  aria-pressed={liveEnabled}
                  disabled={!online || aiReady === false}
                  onClick={toggleLive}
                >
                  <span>
                    <Sparkles size={17} />
                    Gemini bổ sung
                  </span>
                  <i className={`toggle ${liveEnabled ? 'on' : ''}`} />
                </button>
                {aiReady === false && (
                  <p className="info-block">
                    Gemini chưa sẵn sàng ở máy chủ. Camera và AI trên thiết bị vẫn dùng được.
                  </p>
                )}
                <div className="settings-links">
                  <button onClick={choose}>
                    <ImagePlus size={18} />
                    Chọn ảnh có sẵn
                    <ArrowRight size={15} />
                  </button>
                  <button onClick={() => nativeRef.current?.click()}>
                    <Camera size={18} />
                    Mở camera gốc để lấy ảnh
                    <ArrowRight size={15} />
                  </button>
                  <button onClick={() => void askFullScreen()}>
                    <Expand size={18} />
                    Chế độ toàn màn hình
                    <ArrowRight size={15} />
                  </button>
                  <button onClick={() => setSheet('knowledge')}>
                    <Aperture size={18} />
                    Cảm hứng nhiếp ảnh
                    <ArrowRight size={15} />
                  </button>
                  <button onClick={() => setSheet('help')}>
                    <HelpCircle size={18} />
                    Cách sử dụng
                    <ArrowRight size={15} />
                  </button>
                  <button onClick={() => setSheet('privacy')}>
                    <ShieldCheck size={18} />
                    Quyền riêng tư
                    <ArrowRight size={15} />
                  </button>
                  <button
                    onClick={async () => {
                      if (install) {
                        try {
                          await install.prompt();
                          await install.userChoice;
                          setInstall(null);
                        } catch {
                          setSheet('install');
                        }
                      } else setSheet('install');
                    }}
                  >
                    <Smartphone size={18} />
                    Thêm vào điện thoại
                    <ArrowRight size={15} />
                  </button>
                </div>
                <button className="primary-button full" onClick={() => setSheet(null)}>
                  Tiếp tục chụp
                  <Check size={17} />
                </button>
              </>
            )}
            {sheet === 'coach' && (
              <>
                <span className="eyebrow">
                  {subjects.choice ? 'CHO CHỦ THỂ BẠN ĐÃ CHỌN' : 'TỰ NHẬN CẢ NGƯỜI & CẢNH'}
                </span>
                <h2 className="serif-title">{entityLabel}</h2>
                <div className="coach-preview">
                  <CompositionOverlay
                    kind={selected}
                    ratio={exactAspect}
                    flipped={flipped}
                    preview
                  />
                </div>
                <p className="coach-instruction">{quickTip}</p>
                <p className="muted">
                  {localAdvice?.reason ?? live.sample?.reason ?? compositions[selected].tip}
                </p>
                {zoomPlan && (
                  <div className="detail-card">
                    <small>KHOẢNG CÁCH & ZOOM</small>
                    <p>{zoomPlan.text}</p>
                    {zoomPlan.value !== null && !source && (
                      <button className="secondary-button" onClick={applyZoomPlan}>
                        Áp dụng {formatZoom(zoomPlan.value)}
                      </button>
                    )}
                  </div>
                )}
                {instant.status === 'fallback' && (
                  <div className="info-block">
                    AI trên thiết bị chưa tải được. Có thể khoanh vùng để Gemini xem, hoặc thử tải
                    lại model.
                    <button className="text-button" onClick={instant.retry}>
                      Thử tải lại AI
                      <RefreshCw size={14} />
                    </button>
                  </div>
                )}
                {source ? (
                  <AnalysisPanel {...aiPanel} />
                ) : (
                  <>
                    {currentAi && (
                      <div className="cloud-insight">
                        <small>GEMINI · KHUNG VỪA PHÂN TÍCH</small>
                        <h3>{currentAi.primaryTip?.instruction ?? currentAi.summary}</h3>
                        <p>{currentAi.primaryTip?.reason}</p>
                        {currentAi.framing && <p>{currentAi.framing.instruction}</p>}
                        {currentAi.composition && (
                          <button
                            className="secondary-button"
                            onClick={() => setPinned(currentAi.composition!.kind)}
                          >
                            Thử {compositions[currentAi.composition.kind].name}
                            <ArrowRight size={14} />
                          </button>
                        )}
                        {principleLinks.map((p) => (
                          <a
                            key={p.id}
                            className="source-link"
                            href={photoSources[p.source].url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {p.title} · {photoSources[p.source].name}
                          </a>
                        ))}
                      </div>
                    )}
                    {ai.busy && (
                      <p className="status-line">
                        <LoaderCircle className="spin" size={17} />
                        Gemini đang xem chủ thể…
                      </p>
                    )}
                    {ai.error && (
                      <p className="coach-error" role="status">
                        {ai.error}
                        {live.phase === 'cooldown' ? ` Tự thử lại sau ${live.remaining} giây.` : ''}
                      </p>
                    )}
                    <button
                      className="secondary-button full"
                      disabled={!canAnalyze}
                      onClick={requestAnalysis}
                    >
                      <Sparkles size={17} />
                      Phân tích khung hiện tại
                    </button>
                  </>
                )}
                <button className="text-button full" onClick={() => setSheet('knowledge')}>
                  Khám phá nguyên tắc bố cục
                  <ArrowRight size={15} />
                </button>
              </>
            )}
            {sheet === 'compositions' && (
              <>
                <p className="muted">
                  Tự động là mặc định. Chạm một khung nếu muốn thử cách kể khác cho cùng chủ thể.
                </p>
                <button
                  className={`auto-composition ${pinned === null ? 'active' : ''}`}
                  aria-pressed={pinned === null}
                  onClick={() => {
                    setPinned(null);
                    setSheet(null);
                  }}
                >
                  <Sparkles size={18} />
                  Để AI tự gợi ý{pinned === null && <Check size={16} />}
                </button>
                <div className="composition-gallery">
                  {compositionIds.map((id) => (
                    <button
                      key={id}
                      className={selected === id ? 'selected' : ''}
                      aria-pressed={selected === id}
                      onClick={() => {
                        setPinned(id);
                        setSheet(null);
                      }}
                    >
                      <div>
                        <CompositionOverlay kind={id} preview />
                      </div>
                      <strong>{compositions[id].name}</strong>
                    </button>
                  ))}
                </div>
                <button className="secondary-button full" onClick={() => setFlipped(!flipped)}>
                  <FlipHorizontal2 size={17} />
                  Lật hướng bố cục
                </button>
              </>
            )}
            {sheet === 'knowledge' && (
              <>
                <p className="muted">
                  Một bộ nguyên tắc được chọn lọc và biên soạn từ nguồn dưới đây, không phải toàn bộ
                  công thức nhiếp ảnh hay cam kết ảnh nào cũng đẹp. AI kết hợp chúng với chủ thể và
                  đường nét đang thấy.
                </p>
                <div className="principle-list">
                  {photoPrinciples.map((p, i) => (
                    <article key={p.id}>
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      <div>
                        <h3>{p.title}</h3>
                        <p>{p.text}</p>
                        <a href={photoSources[p.source].url} target="_blank" rel="noreferrer">
                          {photoSources[p.source].name}
                          <ArrowRight size={12} />
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
                <p className="fine-print">
                  Nguồn tham khảo phục vụ học tập; không có sự bảo chứng của các nhiếp ảnh gia cho
                  ứng dụng.
                </p>
              </>
            )}
            {sheet === 'help' && (
              <div className="prose">
                <h2 className="serif-title">
                  Bạn chọn điều đáng giữ.
                  <br />
                  <em>AI giúp tìm góc nhìn.</em>
                </h2>
                <ol>
                  <li>
                    Mở link HTTPS bằng Chrome Android và cho phép Camera. Lần đầu chờ bộ AI được
                    tải.
                  </li>
                  <li>
                    Chạm người/đồ vật để chọn. Khi thấy nhiều người, dùng <strong>Cả nhóm</strong>{' '}
                    hoặc chạm vùng khung nhóm. Kéo để khoanh vật chưa được nhận diện.
                  </li>
                  <li>
                    Đường căn đổi theo chủ thể. Nếu mất dấu, chạm chọn lại; vùng khoanh tay cần chọn
                    lại khi lia máy.
                  </li>
                  <li>
                    Dùng nút zoom hoặc chụm hai ngón khi máy hỗ trợ. AI đề nghị zoom hoặc tiến/lùi;
                    bạn quyết định lúc áp dụng.
                  </li>
                  <li>Bật Gemini nếu muốn nhận xét chi tiết hơn. Ảnh chỉ gửi sau khi đồng ý.</li>
                  <li>
                    Chụp, xem và tải ảnh trước khi đóng trang. Nút chụp không đưa các đường hướng
                    dẫn vào ảnh.
                  </li>
                </ol>
                <p className="info-block">
                  Web dùng camera thật bên trong trình duyệt. Tính năng AI không được chèn vào giao
                  diện Camera mặc định của hãng điện thoại.
                </p>
              </div>
            )}
            {sheet === 'privacy' && (
              <div className="prose">
                <p>
                  AI nhận hình chạy trên thiết bị, không gửi ảnh của phần nhận hình đến Google hay
                  máy chủ ứng dụng. Không nhận danh tính, không chấm điểm nhan sắc.
                </p>
                <p>
                  Chỉ khi bật Gemini hoặc yêu cầu phân tích ảnh, khung đã nén cùng vị trí chủ thể và
                  thông tin zoom mới được gửi để tư vấn. Máy chủ ứng dụng không lưu ảnh; Google xử
                  lý theo điều khoản gói API.
                </p>
                <p>
                  Camera dừng khi rời trang; ảnh chụp giữ tạm tối đa bốn ảnh trong phiên. Cache chỉ
                  giữ giao diện/model, không giữ ảnh riêng hoặc API.
                </p>
                <button
                  className="secondary-button full"
                  onClick={() => {
                    try {
                      localStorage.removeItem('goc-dep-live-consent-v1');
                      localStorage.removeItem('goc-dep-consent-v1');
                    } catch {}
                    setLiveEnabled(false);
                    remember('goc-dep-live-enabled-v1', 'no');
                    ai.reset();
                    setToast('Đã dừng Gemini. Lần gửi ảnh tiếp theo sẽ hỏi lại.');
                  }}
                >
                  Xóa đồng ý gửi ảnh Gemini
                </button>
              </div>
            )}
            {sheet === 'install' && (
              <div className="prose">
                <Smartphone size={44} />
                <p>
                  Trong Chrome Android, mở menu <strong>⋮ → Thêm vào màn hình chính</strong> hoặc{' '}
                  <strong>Cài đặt ứng dụng</strong> nếu có.
                </p>
                <p>
                  AI tại máy có thể dùng ngoại tuyến sau khi tài nguyên đã được cache; Gemini cần
                  mạng.
                </p>
              </div>
            )}
          </div>
        </Modal>
      )}
      {consent && (
        <Modal
          title={
            consent === 'live' ? 'Để Gemini xem chủ thể đã chọn?' : 'Phân tích ảnh với Gemini?'
          }
          onClose={() => setConsent(null)}
        >
          <div className="sheet-body prose">
            <div className="consent-icon">
              <ShieldCheck size={34} />
            </div>
            <p>
              {consent === 'live'
                ? 'Một khung ảnh đã nén, vị trí chủ thể và thông tin zoom sẽ được tự gửi định kỳ đến Google Gemini khi máy ổn định.'
                : 'Một khung ảnh đã nén cùng vị trí chủ thể và thông tin zoom sẽ được gửi đến Google Gemini.'}
            </p>
            <p>
              Camera và AI trên máy đã dùng được mà không gửi ảnh. Gemini bổ sung bố cục, hướng dẫn
              zoom và khoảng cách; có thể tiêu quota/phát sinh phí theo gói API. Máy chủ ứng dụng
              không lưu ảnh.
            </p>
            {consent === 'live' && (
              <p>
                Mặc định không nhanh hơn 12 giây/lần, bỏ qua cảnh không đổi, dừng khi rời trang. Bạn
                có thể tắt bất cứ lúc nào.
              </p>
            )}
            <button
              className="primary-button full"
              onClick={() => {
                remember(
                  consent === 'live' ? 'goc-dep-live-consent-v1' : 'goc-dep-consent-v1',
                  'yes',
                );
                if (consent === 'live') {
                  setLiveEnabled(true);
                  remember('goc-dep-live-enabled-v1', 'yes');
                } else runAnalysis();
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
      {review && (
        <Modal
          title="Khoảnh khắc của bạn"
          className="review-modal"
          onClose={() => {
            setReview(null);
            setShooting(false);
          }}
        >
          <div className="sheet-body">
            <div className="review-image">
              <img src={review.url} alt="Ảnh vừa chụp của bạn" />
            </div>
            <p className="review-dimensions">
              {review.width} × {review.height} · JPEG
            </p>
            <div className="review-actions">
              <button
                className="primary-button"
                onClick={() => {
                  downloadPhoto(review);
                  setToast('Ảnh được gửi đến trình tải xuống.');
                }}
              >
                <Download size={17} />
                Tải ảnh về máy
              </button>
              <button
                className="secondary-button"
                onClick={async () => {
                  try {
                    if (!(await sharePhoto(review))) downloadPhoto(review);
                  } catch (e) {
                    if ((e as { name?: string }).name !== 'AbortError')
                      setToast('Chưa chia sẻ được ảnh. Anh/chị có thể tải về.');
                  }
                }}
              >
                <Share2 size={17} />
                Chia sẻ
              </button>
            </div>
            <button
              className="text-button full"
              onClick={() => {
                setReview(null);
                setShooting(false);
              }}
            >
              <Camera size={17} />
              Chụp tiếp
              <ArrowRight size={15} />
            </button>
            <p className="fine-print">
              Ảnh giữ tạm trên thiết bị. Tải về trước khi đóng hoặc tải lại trang.
            </p>
          </div>
        </Modal>
      )}
      {(toast || uploadBusy) && (
        <div className="toast" role="status">
          {uploadBusy ? <LoaderCircle className="spin" size={18} /> : <Info size={18} />}
          <span>{uploadBusy ? 'Đang mở ảnh…' : toast}</span>
          <button aria-label="Đóng thông báo" onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

const guideOrder: GuideStep[] = ['light', 'level', 'distance', 'position', 'steady'];
function GuideSteps({ step }: { step: GuideStep }) {
  const at =
    step === 'ready' ? guideOrder.length : guideOrder.indexOf(step === 'angle' ? 'level' : step);
  return (
    <span className="guide-steps" aria-hidden>
      {guideOrder.map((s, i) => (
        <i key={s} className={at < 0 ? '' : i < at ? 'done' : i === at ? 'now' : ''} />
      ))}
    </span>
  );
}
function GuideIcon({ guide }: { guide: LiveGuide }) {
  const size = 20;
  if (guide.tone === 'ready') return <Check size={size} />;
  if (guide.step === 'light') return <Sun size={size} />;
  if (guide.step === 'steady') return <Hand size={size} />;
  if (guide.step === 'level') return <RotateCw size={size} />;
  if (guide.step === 'subject') return <Focus size={size} />;
  switch (guide.nudge) {
    case 'left':
      return <ArrowLeft size={size} />;
    case 'right':
      return <ArrowRight size={size} />;
    case 'up':
      return <ArrowUp size={size} />;
    case 'down':
      return <ArrowDown size={size} />;
    case 'in':
      return <ZoomIn size={size} />;
    case 'out':
      return <ZoomOut size={size} />;
    default:
      return <Sparkles size={size} />;
  }
}
/** A horizon that stays level with the world while the phone turns. */
function LevelBar({ roll, active }: { roll: number; active: boolean }) {
  const level = Math.abs(roll) <= 1.5;
  return (
    <div
      className={`level-bar ${level ? 'is-level' : ''} ${active ? 'is-active' : ''}`}
      aria-label={level ? 'Máy đang thẳng' : `Máy nghiêng ${Math.abs(Math.round(roll))} độ`}
      role="img"
    >
      <i className="level-tick left" />
      <i className="level-line" style={{ transform: `rotate(${-roll}deg)` }} />
      <i className="level-tick right" />
      {!level && <em>{Math.abs(Math.round(roll))}°</em>}
    </div>
  );
}
