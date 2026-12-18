import { ArrowLeftRight, Check, ChevronDown, Sparkles } from 'lucide-react';
import { compositions, type CompositionId } from '../../shared/compositions';
import { CompositionOverlay } from './CompositionOverlay';
export function CompositionPicker({
  selected,
  suggestions,
  pinned,
  onSelect,
  onAuto,
  onGallery,
  flipped,
  onFlip,
}: {
  selected: CompositionId;
  suggestions: CompositionId[];
  pinned: boolean;
  flipped: boolean;
  onSelect: (id: CompositionId) => void;
  onAuto: () => void;
  onGallery: () => void;
  onFlip: () => void;
}) {
  const options = [...new Set([selected, ...suggestions])].slice(0, 3);
  return (
    <div className="composition-picker">
      <div className="composition-picker-title">
        <button className={pinned ? '' : 'active'} aria-pressed={!pinned} onClick={onAuto}>
          <Sparkles size={13} />
          {pinned ? 'Tự chọn' : 'Tự gợi ý'}
        </button>
        <button onClick={onGallery}>
          12 bố cục
          <ChevronDown size={13} />
        </button>
        <button aria-label="Lật hướng bố cục" aria-pressed={flipped} onClick={onFlip}>
          <ArrowLeftRight size={15} />
        </button>
      </div>
      <div className="composition-chips" aria-label="Bố cục đề xuất">
        {options.map((id) => (
          <button
            key={id}
            onClick={() => onSelect(id)}
            aria-pressed={id === selected}
            className={id === selected ? 'selected' : ''}
          >
            <span>
              <CompositionOverlay kind={id} preview />
            </span>
            {compositions[id].short}
            {id === selected && <Check size={12} />}
          </button>
        ))}
      </div>
    </div>
  );
}
