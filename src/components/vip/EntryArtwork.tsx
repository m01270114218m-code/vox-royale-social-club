export function EntryArtwork({ image, level, name }: { image: string; level: number; name: string }) {
  return (
    <div className="vip-entry-artwork">
      <img src={image} alt={`شريط دخول VIP${level}`} loading="eager" fetchPriority="high" decoding="sync" className="vip-entry-image" />
      <span className="vip-entry-message"><b className="vip-name">{name}</b><span>دخل الغرفة</span></span>
    </div>
  );
}
