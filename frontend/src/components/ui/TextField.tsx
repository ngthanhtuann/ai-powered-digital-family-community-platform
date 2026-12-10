'use client';

import { forwardRef, useId, useState, type InputHTMLAttributes } from 'react';

// Ô nhập theo design-system.md mục 4 và Figma component `Input` (Default / Hover / Focus / Error).
interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  /** Dòng gợi ý luôn hiện dưới ô (ẩn khi có lỗi). */
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, TextFieldProps>(function Input(
  { label, error, hint, id, className = '', type, ...inputProps },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  // Đợt 7: ô mật khẩu có nút hiện/ẩn (học từ shadcn-admin password-input).
  const isPassword = type === 'password';
  const [visible, setVisible] = useState(false);
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <div className="flex w-full flex-col gap-1.5">
      <label htmlFor={inputId} className="text-label text-text-primary">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          type={isPassword && visible ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={[
            'h-[42px] w-full rounded-control border px-3 text-body text-text-primary outline-none',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info',
            'disabled:cursor-not-allowed disabled:opacity-60',
            isPassword ? 'pr-12' : '',
            error
              ? 'border-error bg-surface'
              : 'border-border-strong bg-surface-muted hover:border-secondary hover:shadow-[inset_0_0_0_1px_#C9A84C]',
            className,
          ].join(' ')}
          {...inputProps}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            disabled={inputProps.disabled}
            aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            aria-pressed={visible}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-control text-text-secondary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-info disabled:opacity-60"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
              <circle cx="12" cy="12" r="3" />
              {visible && <path d="M4 4l16 16" />}
            </svg>
          </button>
        )}
      </div>
      {error ? (
        <p id={errorId} className="text-caption text-error">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="text-caption text-text-secondary">
            {hint}
          </p>
        )
      )}
    </div>
  );
});

export const TextField = Input;
