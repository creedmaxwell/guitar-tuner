import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface SheetDialogProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  headerAction?: ReactNode;
  children: ReactNode;
}

export function SheetDialog({
  open,
  title,
  subtitle,
  onClose,
  headerAction,
  children,
}: SheetDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) {
    return <dialog ref={dialogRef} className="stage-sheet" />;
  }

  return (
    <dialog
      ref={dialogRef}
      className="stage-sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="sheet-panel flex max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl border border-white/12 bg-[#12151d] shadow-[0_-16px_48px_rgba(0,0,0,0.7)] sm:rounded-3xl">
        {/* Mobile grabber indicator */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/8 px-4 pt-2 pb-3 sm:pt-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-zinc-100">{title}</h2>
            {subtitle && <p className="truncate text-xs text-zinc-400">{subtitle}</p>}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {headerAction}
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Sheet Body */}
        <div className="sheet-scroll flex-1 overflow-y-auto px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </dialog>
  );
}
