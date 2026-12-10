'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { errorText, yearOf } from '@/components/genealogy/RelationModal';
import { genealogyApi, type Person } from '@/services/genealogy';

/**
 * Chọn một người trong dòng họ theo tên (dùng ở Tra cứu xưng hô và Câu chuyện gia đình).
 * Gõ tên để lọc (tìm không dấu, SCRUM-102); API trả tối đa 100 người mỗi lần.
 */
export function PersonPicker({ label, familyId, value, exclude = '', emptyLabel = 'Chọn người', disabledIds, optionDisabled, onChange }: {
  label: string;
  familyId: string;
  value: string;
  exclude?: string;
  /** Nhãn của lựa chọn trống, ví dụ "Không gắn với ai" khi trường không bắt buộc. */
  emptyLabel?: string;
  /** Người hiện trong danh sách nhưng không chọn được (ví dụ đã là người tiêu biểu). */
  disabledIds?: ReadonlySet<string>;
  /** Khóa theo dữ liệu của người, ví dụ chưa có tài khoản thì không thêm làm người tham dự được. */
  optionDisabled?: (p: Person) => boolean;
  onChange: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const people = useQuery({
    queryKey: ['persons-pick', familyId, q.trim()],
    queryFn: () => genealogyApi.persons(familyId, { q: q.trim() || undefined, page: 0, size: 100, sort: 'fullName,asc' }),
    placeholderData: keepPreviousData,
    enabled: Boolean(familyId),
  });
  const options = people.data?.items.filter((p) => p.id !== exclude) ?? [];
  const more = (people.data?.meta.total ?? 0) > (people.data?.items.length ?? 0);
  // Người đã chọn có thể không còn trong kết quả lọc mới; vẫn giữ trong danh sách để ô chọn không trống.
  const chosen = useQuery({
    queryKey: ['person', value],
    queryFn: () => genealogyApi.person(value),
    enabled: Boolean(value) && !options.some((p) => p.id === value),
  });

  return (
    <div className="grid gap-1.5 text-label">
      <span>{label}</span>
      <div className="overflow-hidden rounded-control border border-border-strong bg-surface-muted focus-within:outline focus-within:outline-2 focus-within:outline-info">
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search aria-hidden="true" size={16} strokeWidth={1.5} className="shrink-0 text-text-secondary" />
          <input aria-label={`Lọc ${label} theo tên`} maxLength={100} value={q} placeholder="Gõ tên để lọc"
            onChange={(e) => setQ(e.target.value)}
            className="h-[42px] w-full bg-transparent text-body outline-none" />
        </div>
        <select aria-label={label} value={value} disabled={!people.data} onChange={(e) => onChange(e.target.value)}
          className="h-[42px] w-full bg-transparent px-3 text-body outline-none">
          <option value="">{!people.data ? 'Đang tải...' : options.length ? emptyLabel : 'Không tìm thấy ai'}</option>
          {chosen.data && !options.some((p) => p.id === value) && (
            <option value={value}>{chosen.data.fullName}</option>
          )}
          {options.map((p) => <option key={p.id} value={p.id} disabled={disabledIds?.has(p.id ?? '') || optionDisabled?.(p)}>{p.fullName}{yearOf(p) ? ` (${yearOf(p)})` : ''}</option>)}
        </select>
      </div>
      {more && <p className="text-caption font-normal text-text-secondary">Chỉ hiện 100 người đầu, gõ tên để tìm người khác.</p>}
      {people.isError && <p role="alert" className="text-body font-normal text-error">{errorText(people.error)}</p>}
    </div>
  );
}
