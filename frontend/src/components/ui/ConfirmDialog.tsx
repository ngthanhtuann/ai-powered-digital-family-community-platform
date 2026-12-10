'use client';

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

export interface ConfirmOptions {
  title: string;
  /** Nêu rõ đối tượng, hậu quả và cách hoàn tác (nếu có). */
  message: ReactNode;
  confirmText: string;
  /** Nút xác nhận màu đỏ (Danger) cho xóa, ẩn, hủy. */
  danger?: boolean;
}

/**
 * Hộp xác nhận dùng chung thay window.confirm: cùng khung Modal của design system.
 * Dùng: const [confirm, confirmDialog] = useConfirm(); if (await confirm({...})) ...; và đặt {confirmDialog} trong JSX.
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | undefined>(undefined);

  const confirm = useCallback((next: ConfirmOptions) => {
    resolver.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = undefined;
    setOptions(null);
  };

  const dialog = options && (
    <Modal
      open
      title={options.title}
      onClose={() => close(false)}
      actions={
        <>
          <Button variant="secondary" fullWidth={false} onClick={() => close(false)}>
            Hủy
          </Button>
          <Button
            variant={options.danger ? 'danger' : 'primary'}
            fullWidth={false}
            onClick={() => close(true)}
          >
            {options.confirmText}
          </Button>
        </>
      }
    >
      <div className="text-body">{options.message}</div>
    </Modal>
  );
  return [confirm, dialog];
}
