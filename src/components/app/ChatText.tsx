import { bubbles, type BubbleKey } from './data';
export function ChatText({bubble,text}:{bubble:BubbleKey;text:string}) {
  if(bubble==='none')return <div className="chat-plain mt-0.5 w-fit max-w-[265px] break-words rounded-2xl border border-white/15 bg-white/12 px-3.5 py-2 text-[15px] font-semibold leading-relaxed text-white shadow-sm">{text}</div>;
  const art=bubbles[bubble];
  return <div className="chat-art-bubble relative isolate mt-1 w-fit min-w-28 max-w-[255px] break-words px-5 py-4 text-[15px] font-semibold leading-relaxed text-white">
    {art?.img&&<img src={art.img} alt="" className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-fill"/>}
    <span>{text}</span>
  </div>;
}