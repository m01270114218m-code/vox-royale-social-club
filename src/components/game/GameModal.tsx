import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { ART } from "@/game/assets";

export function GameModal({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-x-0 bottom-0 z-40 mx-auto h-(--sheet-h) max-w-[460px] rounded-t-[1.25rem] bg-fw-ink/70 backdrop-blur-xs" />
        <Dialog.Content
          dir="rtl"
          aria-describedby={undefined}
          className="fixed bottom-[calc(var(--sheet-h)*0.1)] left-1/2 z-50 w-[min(92vw,400px)] -translate-x-1/2 rounded-3xl border-4 border-fw-panel bg-fw-cream shadow-fw-board animate-fw-pop outline-hidden"
        >
          <div className="relative -mt-5 flex justify-center">
            <Dialog.Title className="rounded-2xl border-b-4 border-fw-fw-panel-deep bg-fw-panel px-6 py-1 font-fw-display text-lg text-fw-cream shadow-fw-board">
              {title}
            </Dialog.Title>
          </div>
          <Dialog.Close
            aria-label="إغلاق"
            className="absolute -top-4 -left-4 size-11 rounded-full transition-transform active:scale-90"
          >
            <img src={ART.btnClose} alt="" className="size-full" />
          </Dialog.Close>
          <div className="max-h-[calc(var(--sheet-h)*0.68)] overflow-y-auto p-3 pt-2 text-fw-ink">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
