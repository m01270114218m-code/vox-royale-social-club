import { useEffect, useState } from "react";
import { Media } from "./ui";
import { useCloud } from "./cloud";
import { supabase } from "@/integrations/supabase/client";

type BarEvent = { key: number; kind: "lucky" | "luxury"; gift: any; quantity: number; sender: string; recipient: string; roomId: string };

export function GiftBarsOverlay({ activeRoomDbId }: { activeRoomDbId?: string }) {
  const { data } = useCloud();
  const [current, setCurrent] = useState<BarEvent | null>(null);

  useEffect(() => {
    if (!data?.roomList?.length) return;
    const channels = data.roomList.filter(room => room.dbId).map(room => {
      const roomId = String(room.dbId);
      return supabase.channel("global-room-gifts:" + roomId)
        .on("broadcast", { event: "gift_animation" }, message => {
          const payload = (message["payload"] ?? {}) as { roomId?: string; gift?: any; senderId?: string; quantity?: number; targetIds?: string[] };
          if (String(payload.roomId ?? "") !== roomId || !payload.gift) return;
          const sender = data.profiles.find(profile => profile.id === payload.senderId);
          const receiverId = Array.isArray(payload.targetIds) ? payload.targetIds[0] : "";
          const receiver = data.profiles.find(profile => profile.id === receiverId);
          const kind = payload.gift.lucky ? "lucky" : payload.gift.animated ? "luxury" : null;
          if (!kind) return;
          try {
            if (!activeRoomDbId && data.profile?.id && localStorage.getItem("vox-hide-outside-effects:" + data.profile.id) === "true") return;
          } catch { /* storage can be unavailable */ }
          const key = Date.now() + Math.random();
          setCurrent({
            key,
            kind,
            gift: payload.gift,
            quantity: Math.max(1, Number(payload.quantity) || 1),
            sender: sender?.name || "مستخدم",
            recipient: receiver?.name || "أحد أعضاء الغرفة",
            roomId,
          });
          window.setTimeout(() => setCurrent(value => value?.key === key ? null : value), 2600);
        })
        .subscribe();
    });
    return () => { channels.forEach(channel => { void supabase.removeChannel(channel); }); };
  }, [data?.roomList, data?.profiles, data?.profile?.id, activeRoomDbId]);

  if (!current || activeRoomDbId) return null;
  const row = data?.settings?.find(item => item.key === "room_gift_bars");
  const cfg = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? row.value as Record<string, unknown> : {};
  const lucky = current.kind === "lucky";
  if (lucky && cfg["lucky_bar_enabled"] === false) return null;
  if (!lucky && cfg["luxury_bar_enabled"] === false) return null;
  const assetId = String(cfg[lucky ? "lucky_bar_asset_id" : "luxury_bar_asset_id"] ?? "");
  const asset = data?.assets.find(item => item.id === assetId);
  const height = Math.max(36, Math.min(260, Number(cfg[lucky ? "lucky_bar_height" : "luxury_bar_height"] ?? 104)));
  const width = Math.max(120, Math.min(420, Number(cfg[lucky ? "lucky_bar_width" : "luxury_bar_width"] ?? 300)));
  const position = String(cfg[lucky ? "lucky_bar_position" : "luxury_bar_position"] ?? "top");
  const fieldsRaw = cfg[lucky ? "lucky_bar_fields" : "luxury_bar_fields"];
  const fields = Array.isArray(fieldsRaw) ? fieldsRaw as string[] : ["gift_image", "sender", lucky ? "lucky_percent" : "gift_count"];
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[46] flex justify-center px-2" style={{ top: position === "top" ? 72 : position === "center" ? "42%" : undefined, bottom: position === "bottom" ? 72 : undefined }}>
      <div className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-white/35 shadow-xl" style={{ width, height, background: asset?.url ? "transparent" : "linear-gradient(110deg,#192d55,#7c4d9b,#d69a39)" }}>
        {asset?.url && <Media src={asset.url} mime={asset.mime} className="absolute inset-0 h-full w-full object-fill" />}
        <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/20 px-3 text-center text-white drop-shadow-[0_1px_3px_rgba(0,0,0,.9)]">
          {fields.includes("gift_image") && <Media src={String(current.gift.img ?? "")} mime={String(current.gift.mime ?? "")} className="h-[75%] w-[22%] object-contain" loop={false}/>}
          <div className="min-w-0 leading-tight">
            {fields.includes("sender") && <p className="truncate text-[12px] font-black">{current.sender}</p>}
            <p className="truncate text-[11px] font-bold">{String(current.gift.n ?? "هدية")}{fields.includes("gift_count") ? " ×" + String(current.quantity) : ""}</p>
            {lucky && fields.includes("lucky_percent") && <p className="text-[10px] font-black">هدية حظ · تابعوا الشريط داخل الغرفة</p>}
            <p className="truncate text-[10px]">إلى {current.recipient}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
