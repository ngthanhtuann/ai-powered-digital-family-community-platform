'use client';

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface ActionMenuItem {
  label: string;
  onSelect: () => void;
  /** Kẻ vạch phân cách phía trên mục này. */
  separated?: boolean;
}

/** Nút "⋯" (hoặc icon truyền vào) mở danh sách thao tác; Escape hoặc bấm ra ngoài để đóng. */
export function ActionMenu({ label, items, icon, className = '', buttonClassName, align = 'right' }: {
  label: string;
  items: ActionMenuItem[];
  icon?: ReactNode;
  className?: string;
  buttonClassName?: string;
  /** Cạnh của menu thẳng với cạnh nút; nút ở sát mép trái thì dùng 'left' để menu không tràn ra ngoài màn hẹp. */
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  // Menu đặt position: fixed theo vị trí nút, để không bị cắt khi nằm trong khung cuộn (bảng overflow-x-auto).
  const [position, setPosition] = useState<CSSProperties>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    // Vị trí fixed không đi theo trang khi cuộn: đóng menu thay vì để nó lơ lửng sai chỗ.
    const close = () => setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  if (items.length === 0) return null;
  return (
    <div ref={rootRef} className={`relative shrink-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => {
          if (!open && buttonRef.current) {
            const rect = buttonRef.current.getBoundingClientRect();
            const menuHeight = items.length * 48 + 8;
            const below = window.innerHeight - rect.bottom >= menuHeight + 8 || rect.top < menuHeight + 8;
            setPosition({
              ...(below ? { top: rect.bottom + 4 } : { bottom: window.innerHeight - rect.top + 4 }),
              ...(align === 'left' ? { left: rect.left } : { right: window.innerWidth - rect.right }),
            });
          }
          setOpen((value) => !value);
        }}
        className={buttonClassName ?? 'flex h-11 w-11 items-center justify-center rounded-control text-text-primary hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info'}
      >
        {icon ?? <MoreHorizontal aria-hidden="true" size={20} strokeWidth={1.5} />}
      </button>
      {open && (
        <ul
          id={menuId}
          style={position}
          className={`fixed z-30 w-60 rounded-card border border-border bg-surface p-1 shadow-overlay`}
        >
          {items.map((item) => (
            <li
              key={item.label}
              className={item.separated ? 'mt-1 border-t border-border pt-1' : undefined}
            >
              <button
                type="button"
                className="flex min-h-11 w-full items-center rounded-control px-3 text-left text-body hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-info"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
