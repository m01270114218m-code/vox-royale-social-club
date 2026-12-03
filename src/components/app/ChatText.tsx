import { bubbles, type BubbleKey } from './data';

export function ChatText({ bubble, text, vipAsset }: { bubble: BubbleKey; text: string; vipAsset?: string | null }) {
  if (vipAsset) return <div className="vip-chat-bubble relative isolate mt-1 w-fit min-w-32 max-w-[255px] break-words px-6 py-4 text-center text-[13px] font-bold leading-relaxed text-white">
    <img src={vipAsset} alt="" className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-fill" />
    <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,.9)]">{text}</span>
  </div>;
  if (bubble === 'none') return <p className="chat-plain mt-0.5 max-w-[265px] break-words text-[13px] leading-relaxed">{text}</p>;
  const art = bubbles[bubble];
  return <div className="chat-art-bubble relative isolate mt-1 w-fit min-w-28 max-w-[255px] break-words px-5 py-4 text-[13px] font-semibold leading-relaxed text-navy">
    {art?.img && <img src={art.img} alt="" className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-fill" />}
    <span>{text}</span>
  </div>;
}
