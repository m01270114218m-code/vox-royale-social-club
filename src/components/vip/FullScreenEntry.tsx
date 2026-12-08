import { useEffect } from "react";
import { RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EntryArtwork } from "./EntryArtwork";
import type { EntryKind } from "./useEntryPreview";
import { entryPresentation } from "./entryPresentation";

export function FullScreenEntry({ level, image, bar, kind, name, onClose, onReplay }: {
  level: number; image: string; bar: string; kind: EntryKind; name: string;
  onClose: () => void; onReplay: () => void;
}) {
  const { showMount, showBar } = entryPresentation(kind);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  return (
    <div className={`vip-cinematic vip-cinematic-${kind}`} role="dialog" aria-modal="true" aria-label={`${kind === "mount" ? "دخولية" : "شريط دخول"} VIP${level}`}>
      {showMount && <div className="vip-cinematic-lines" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}
      </div>}
      <div className="vip-cinematic-controls">
        <Button variant="ghost" size="icon" aria-label="إغلاق الدخولية" onClick={onClose}><X /></Button>
        <Button variant="ghost" size="icon" aria-label="إعادة الدخولية" onClick={onReplay}><RotateCcw /></Button>
      </div>
      {showMount && <div className="vip-cinematic-flight">
        <img src={image} alt={`دخولية VIP${level} المتحركة`} loading="eager" fetchPriority="high" decoding="async" className="vip-cinematic-creature" />
        <div className="vip-cinematic-dust" aria-hidden="true">
          {Array.from({ length: 20 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}
        </div>
      </div>}
      {showBar && <div className="vip-cinematic-announcement" role="status">
        <EntryArtwork image={bar} level={level} name={name} />
      </div>}
      <div className="vip-cinematic-progress" aria-hidden="true" />
    </div>
  );
}