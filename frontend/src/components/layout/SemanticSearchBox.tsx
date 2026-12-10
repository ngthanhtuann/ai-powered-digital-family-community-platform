'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAdminFamily } from '@/components/admin/AdminFamilyPicker';

export function SemanticSearchBox({ systemAdmin = false }: { systemAdmin?: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  // Quản trị hệ thống tìm trong gia đình đang chọn ở ô "Đang xem" trên header.
  const familyId = useAdminFamily() ?? '';
  // Màn hẹp (dưới 768px) ô tìm chỉ rộng khoảng 150px: dùng gợi ý ngắn để chữ không bị cắt.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => setNarrow(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim();
    if (value) {
      const params = new URLSearchParams({ q: value });
      if (systemAdmin && familyId) params.set('familyId', familyId);
      router.push(`/search?${params.toString()}`);
    }
  }

  return (
    <form onSubmit={submit} role="search" className="flex w-full max-w-2xl items-center gap-2">
      <label className="sr-only" htmlFor="global-semantic-search">Tìm kiếm trong gia đình</label>
      <input
        id="global-semantic-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        maxLength={500}
        placeholder={narrow ? 'Tìm kiếm…' : 'Tìm người, bài đăng, tài liệu…'}
        className="min-h-11 min-w-0 flex-1 rounded-control border border-border-strong bg-background px-3 text-body outline-none focus:border-info focus:ring-2 focus:ring-info/30"
      />
      <button
        type="submit"
        aria-label="Tìm kiếm"
        className="inline-flex min-h-11 items-center gap-2 rounded-control bg-secondary px-4 text-label text-text-primary hover:bg-gold-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info"
      >
        <Search aria-hidden="true" size={18} />
        <span className="hidden md:inline">Tìm</span>
      </button>
    </form>
  );
}
