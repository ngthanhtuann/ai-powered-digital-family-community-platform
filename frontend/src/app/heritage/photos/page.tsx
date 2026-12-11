'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AccessState, useHeritageAccess } from '@/components/heritage/HeritageAccess';
import { HeritageHeader, HeritagePage } from '@/components/heritage/HeritageHeader';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { TextField } from '@/components/ui/TextField';
import { ApiError } from '@/lib/api';
import { heritageApi, type HeritagePhoto } from '@/services/heritage';
import { communityApi } from '@/services/community/posts';
import { formatDate } from '@/lib/datetime';
import { AdminFamilyPicker, useAdminFamily } from '@/components/admin/AdminFamilyPicker';

const LIGHTBOX_BUTTON = 'min-h-11 rounded-control border border-cream-on-dark/40 px-3 text-label';
const LIGHTBOX_ARROW =
  'absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-primary/70 text-[28px] leading-none text-cream-on-dark hover:bg-primary';

function ProtectedPhoto({ photo, className }: { photo: HeritagePhoto; className: string }) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setSrc('');
    setError('');

    heritageApi
      .file(photo.contentUrl)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Không tải được ảnh.');
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo.contentUrl]);

  if (error)
    return (
      <span
        role="img"
        aria-label="Không tải được ảnh"
        className={`${className} flex items-center justify-center bg-surface-muted p-3 text-center text-caption text-error`}
      >
        {error}
      </span>
    );
  if (!src)
    return (
      <span aria-label="Đang tải ảnh" className={`${className} animate-pulse bg-surface-muted`} />
    );
  return (
    <Image
      src={src}
      alt={photo.caption || 'Ảnh di sản gia đình'}
      width={1600}
      height={1200}
      unoptimized
      className={className}
    />
  );
}

export default function HeritagePhotosPage() {
  const access = useHeritageAccess();
  const queryClient = useQueryClient();
  const adminFamily = useAdminFamily() ?? ''; // gia đình chung chọn ở header (SCRUM-118)
  const [targetMediaId, setTargetMediaId] = useState('');
  const [caption, setCaption] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [slideshow, setSlideshow] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const familyId = access.isSystemAdmin ? adminFamily.trim() : (access.familyId ?? '');
  const enabled = access.isReady && Boolean(familyId);

  useEffect(() => {
    setTargetMediaId(new URLSearchParams(window.location.search).get('mediaId') ?? '');
  }, []);

  const photos = useInfiniteQuery({
    queryKey: ['heritage-photos', familyId, targetMediaId],
    queryFn: ({ pageParam }) =>
      heritageApi.photos({
        familyId: access.isSystemAdmin ? familyId : undefined,
        mediaId: targetMediaId || undefined,
        page: pageParam,
        size: targetMediaId ? 1 : 24,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((count, page) => count + page.items.length, 0);
      return loaded < lastPage.meta.total ? lastPage.meta.page + 1 : undefined;
    },
    enabled,
  });
  const items = useMemo(
    () => photos.data?.pages.flatMap((page) => page.items) ?? [],
    [photos.data],
  );
  useEffect(() => {
    if (targetMediaId && items.some((photo) => photo.mediaId === targetMediaId)) {
      setSelected(targetMediaId);
    }
  }, [items, targetMediaId]);
  const closeUpload = () => {
    setUploadOpen(false);
    setUploadError('');
  };
  const selectedIndex = items.findIndex((photo) => photo.mediaId === selected);
  const activePhoto = selectedIndex >= 0 ? items[selectedIndex] : null;
  const navigable = items.length > 1 && !targetMediaId;
  // BR-COM-10: ảnh HERITAGE do người tải lên, BRANCH_ADMIN, SYSTEM_ADMIN xóa; ảnh đang gắn tài liệu lịch sử trả 409 CONFLICT_001.
  const removePhoto = useMutation({
    mutationFn: (mediaId: string) => communityApi.deleteMedia(mediaId),
    onSuccess: async () => {
      setConfirmingDelete(false);
      setSelected(null);
      await queryClient.invalidateQueries({ queryKey: ['heritage-photos', familyId] });
    },
  });
  // Đổi ảnh đang xem thì bỏ bước xác nhận xóa và lỗi cũ.
  const resetRemove = removePhoto.reset;
  useEffect(() => {
    setConfirmingDelete(false);
    resetRemove();
  }, [selected, resetRemove]);
  // Hộp xem ảnh là <dialog> mở bằng showModal(): trình duyệt tự chuyển và giữ tiêu điểm bên trong, Escape đóng.
  const lightbox = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = lightbox.current;
    if (!dialog) return;
    if (activePhoto && !dialog.open) dialog.showModal();
    if (!activePhoto && dialog.open) dialog.close();
  }, [activePhoto]);

  const upload = useMutation({
    mutationFn: ({ file, photoCaption }: { file: File; photoCaption: string }) =>
      heritageApi.upload(file, familyId, photoCaption),
    onSuccess: async () => {
      setCaption('');
      setUploadError('');
      await queryClient.invalidateQueries({ queryKey: ['heritage-photos', familyId] });
    },
    onError: (reason: unknown) =>
      setUploadError(
        reason instanceof ApiError
          ? `${reason.code}: ${reason.message}`
          : reason instanceof Error
            ? reason.message
            : 'Không thể tải ảnh lên.',
      ),
  });

  useEffect(() => {
    if (!activePhoto) {
      setSlideshow(false);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
      if (event.key === 'ArrowRight')
        setSelected(items[(selectedIndex + 1) % items.length]?.mediaId ?? null);
      if (event.key === 'ArrowLeft')
        setSelected(items[(selectedIndex - 1 + items.length) % items.length]?.mediaId ?? null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePhoto, items, selectedIndex]);

  useEffect(() => {
    if (!slideshow || items.length < 2) return;
    const timer = window.setInterval(() => {
      setSelected((current) => {
        const index = items.findIndex((photo) => photo.mediaId === current);
        return items[(index + 1) % items.length]?.mediaId ?? null;
      });
    }, 3500);
    return () => window.clearInterval(timer);
  }, [slideshow, items]);

  const accessError =
    (access.membership.error as Error | undefined)?.message ??
    (access.profile.error as Error | undefined)?.message;
  const dataError = (photos.error as ApiError | undefined)?.message;

  return (
    <HeritagePage>
      <HeritageHeader title="Thư viện ảnh" />
      <div className="mt-6">
        <AccessState
          loading={access.membership.isLoading || access.profile.isLoading}
          error={accessError}
        />
      </div>
      {access.isSystemAdmin && access.isReady && (
        <div className="mt-5 max-w-xl">
          <AdminFamilyPicker />
        </div>
      )}
      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-section-title">Ảnh đã lưu</h2>
            <p className="mt-1 text-caption text-text-secondary">
              {items.length > 0
                ? `${photos.data?.pages[0]?.meta.total ?? items.length} ảnh · bấm ảnh để xem lớn`
                : 'Ảnh gia đình được lưu riêng; ảnh đã gắn với tài liệu sẽ hiển thị trong kho lưu trữ.'}
            </p>
          </div>
          {enabled && (
            <Button className="md:w-auto" onClick={() => setUploadOpen(true)}>
              ＋ Thêm ảnh
            </Button>
          )}
        </div>
        {dataError && (
          <p role="alert" className="mt-4 rounded-control bg-error-soft p-3 text-body text-error">
            {dataError}
          </p>
        )}
        {!enabled && access.isReady && (
          <p className="mt-4 text-body text-text-secondary">
            {access.isSystemAdmin
              ? 'Nhập Family ID để xem thư viện.'
              : 'Tài khoản chưa được liên kết với gia đình.'}
          </p>
        )}
        {enabled && photos.isLoading && (
          <p className="mt-4 text-body text-text-secondary">Đang tải ảnh...</p>
        )}
        {enabled && !photos.isLoading && items.length === 0 && !dataError && (
          <div className="mt-4 flex flex-col items-center gap-3 rounded-card border border-dashed border-border-strong p-8 text-center">
            <p className="text-body text-text-secondary">Chưa có ảnh trong thư viện.</p>
            <Button variant="secondary" className="md:w-auto" onClick={() => setUploadOpen(true)}>
              ＋ Thêm ảnh đầu tiên
            </Button>
          </div>
        )}
        {/* Đợt 7: lưới ô vuông phủ kín, chú thích đè ở đáy ảnh (học cách bày của react-photo-album). */}
        <ul className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3 lg:grid-cols-4">
          {items.map((photo) => (
            <li key={photo.mediaId}>
              <button
                type="button"
                aria-label={`Xem ảnh: ${photo.caption || formatDate(photo.createdAt)}`}
                className="group relative block aspect-square w-full overflow-hidden rounded-card bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info"
                onClick={() => setSelected(photo.mediaId)}
              >
                <ProtectedPhoto
                  photo={photo}
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
                <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-primary/85 to-transparent px-3 pb-2 pt-6 text-left text-caption text-cream-on-dark">
                  {photo.caption || formatDate(photo.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {photos.hasNextPage && (
          <div className="mt-5 text-center">
            <Button
              variant="secondary"
              className="md:w-auto"
              disabled={photos.isFetchingNextPage}
              onClick={() => photos.fetchNextPage()}
            >
              {photos.isFetchingNextPage ? 'Đang tải...' : 'Tải thêm ảnh'}
            </Button>
          </div>
        )}
      </section>

      <Modal
        open={uploadOpen}
        title="Thêm ảnh vào thư viện"
        description="JPG, PNG hoặc WebP, tối đa 5 MB."
        onClose={closeUpload}
        actions={
          <>
            <Button variant="secondary" className="md:w-auto" onClick={closeUpload}>
              Hủy
            </Button>
            <Button className="md:w-auto" type="submit" form="upload-photo-form" disabled={upload.isPending}>
              {upload.isPending ? 'Đang tải...' : 'Tải ảnh lên'}
            </Button>
          </>
        }
      >
        <form
          id="upload-photo-form"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const input = form.elements.namedItem('photo') as HTMLInputElement | null;
            const file = input?.files?.[0];
            setUploadError('');
            if (!file) {
              setUploadError('Vui lòng chọn ảnh cần tải lên.');
              return;
            }
            if (
              !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
              file.size > 5 * 1024 * 1024
            ) {
              setUploadError('Ảnh phải có định dạng JPG, PNG hoặc WebP và không vượt quá 5 MB.');
              return;
            }
            upload.mutate(
              { file, photoCaption: caption },
              {
                onSuccess: () => {
                  form.reset();
                  setUploadOpen(false);
                },
              },
            );
          }}
        >
          <label className="flex flex-col gap-1.5 text-label">
            Chọn ảnh
            <input
              name="photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="rounded-control border border-border-strong bg-surface-muted px-3 py-2 text-body"
            />
          </label>
          <TextField
            label="Chú thích"
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            maxLength={255}
            placeholder="Mô tả ảnh để dễ tìm kiếm"
          />
          {uploadError && (
            <p role="alert" className="text-body text-error">
              {uploadError}
            </p>
          )}
        </form>
      </Modal>

      {/* Bấm nền để đóng; bàn phím đóng bằng Escape qua sự kiện cancel gốc của <dialog>. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <dialog
        ref={lightbox}
        aria-label="Xem ảnh"
        className="m-0 h-full max-h-none w-full max-w-none bg-primary/95 p-4 text-cream-on-dark backdrop:bg-transparent"
        onCancel={(event) => {
          event.preventDefault();
          setSelected(null);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSelected(null);
        }}
      >
        {activePhoto && (
          // Đợt 7: bộ đếm và nút Đóng ở trên, ‹ › hai bên ảnh, chú thích ở dưới (học từ yet-another-react-lightbox).
          <div className="mx-auto flex h-full w-full max-w-6xl flex-col gap-3">
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-label" aria-live="polite">
                {selectedIndex + 1} / {items.length}
              </span>
              <div className="flex gap-2">
                {navigable && (
                  <button type="button" className={LIGHTBOX_BUTTON} onClick={() => setSlideshow((value) => !value)}>
                    {slideshow ? 'Tạm dừng' : 'Trình chiếu'}
                  </button>
                )}
                {access.isAdmin && !confirmingDelete && (
                  <button type="button" className={LIGHTBOX_BUTTON} onClick={() => setConfirmingDelete(true)}>
                    Xóa ảnh
                  </button>
                )}
                <button type="button" className={LIGHTBOX_BUTTON} onClick={() => setSelected(null)}>
                  ✕ Đóng
                </button>
              </div>
            </div>
            {/* Xác nhận ngay trong hộp xem ảnh: hộp Modal thường nằm dưới lớp <dialog> đang mở nên không bấm được. */}
            {confirmingDelete && (
              <div role="alertdialog" aria-label="Xác nhận xóa ảnh"
                className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-error-soft p-3 text-text-primary">
                <p className="text-body">Xóa ảnh này khỏi album dòng họ? Ảnh đang gắn với tài liệu lịch sử thì không xóa được.</p>
                <div className="flex gap-2">
                  <Button variant="secondary" fullWidth={false} onClick={() => setConfirmingDelete(false)}>Hủy</Button>
                  <Button variant="danger" fullWidth={false} loading={removePhoto.isPending}
                    onClick={() => removePhoto.mutate(activePhoto.mediaId)}>Xóa ảnh</Button>
                </div>
              </div>
            )}
            {removePhoto.isError && (
              <p role="alert" className="rounded-control bg-error-soft p-3 text-body text-error">
                {removePhoto.error instanceof ApiError && removePhoto.error.code === 'CONFLICT_001'
                  ? 'Ảnh đang được dùng cho một tài liệu lịch sử, hãy gỡ khỏi tài liệu trước khi xóa.'
                  : removePhoto.error.message}
              </p>
            )}
            <div className="relative flex min-h-0 flex-1 items-center justify-center">
              <ProtectedPhoto photo={activePhoto} className="max-h-full max-w-full object-contain" />
              {navigable && (
                <>
                  <button
                    type="button"
                    aria-label="Ảnh trước"
                    className={`${LIGHTBOX_ARROW} left-0`}
                    onClick={() => setSelected(items[(selectedIndex - 1 + items.length) % items.length]?.mediaId ?? null)}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    aria-label="Ảnh sau"
                    className={`${LIGHTBOX_ARROW} right-0`}
                    onClick={() => setSelected(items[(selectedIndex + 1) % items.length]?.mediaId ?? null)}
                  >
                    ›
                  </button>
                </>
              )}
            </div>
            <p className="text-center text-body">
              {activePhoto.caption ? `${activePhoto.caption} · ` : ''}
              {formatDate(activePhoto.createdAt)}
            </p>
          </div>
        )}
      </dialog>
    </HeritagePage>
  );
}
