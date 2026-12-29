"use client";

import { X } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";

/** A dialog that is open for as long as it is rendered. The browser handles focus and the Escape key. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
      className="modal m-auto max-h-[90dvh] w-[calc(100%-24px)] max-w-md overflow-y-auto rounded-xl bg-card p-0 text-foreground shadow-2xl backdrop:bg-foreground/50 max-sm:mb-3"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-2xl font-bold tracking-[-0.01em]">{title}</h2>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted"><X aria-hidden size={20} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
