'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { EventGallery } from '@/components/events/EventGallery';
import {
  eventsApi,
  type Event,
  type EventRequest,
  type RsvpStatus,
} from '@/services/events/events';
import { FAMILY_TIME_ZONE, formatDateTime, fromFamilyInput, toFamilyInput } from '@/lib/datetime';
import { AdminFamilyPicker, useAdminFamily } from '@/components/admin/AdminFamilyPicker';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { useBranchScope } from '@/components/heritage/HeritageAccess';
import { PersonPicker } from '@/components/genealogy/PersonPicker';
import { genealogyApi } from '@/services/genealogy';
import { ApiError } from '@/lib/api';

const inputClass =
  'min-w-0 w-full rounded-control border border-border-strong bg-surface-muted px-3 py-2 text-body ' +
  'text-text-primary outline-none focus-visible:outline-2 focus-visible:outline-info';
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Có lỗi xảy ra.');
const formatTime = (value: string) => formatDateTime(value);
// Ô datetime-local nhập theo giờ dòng họ (Asia/Ho_Chi_Minh), khớp giờ hiển thị và giờ backend dùng để nhắc.
const localDateTime = toFamilyInput;
const iso = fromFamilyInput;
const statusNames: Record<RsvpStatus, string> = {
  GOING: 'Tham dự',
  NOT_GOING: 'Không tham dự',
  MAYBE: 'Có thể',
};

// Cùng giới hạn với CreateEvent ở backend; backend vẫn kiểm tra lại.
const eventSchema = z
  .object({
    title: z.string().trim().min(1, 'Tên sự kiện không được để trống').max(255, 'Tối đa 255 ký tự'),
    start: z.string().min(1, 'Chọn thời gian bắt đầu'),
    end: z.string(),
    location: z.string().trim().max(255, 'Tối đa 255 ký tự'),
    description: z.string().max(5000, 'Tối đa 5000 ký tự'),
  })
  .refine((value) => !value.end || new Date(value.end) > new Date(value.start), {
    path: ['end'],
    message: 'Kết thúc phải sau thời điểm bắt đầu',
  });
type EventValues = z.infer<typeof eventSchema>;
const emptyEvent: EventValues = { title: '', start: '', end: '', location: '', description: '' };

function EventFields({
  idPrefix,
  register,
  errors,
}: {
  idPrefix: string;
  register: UseFormRegister<EventValues>;
  errors: FieldErrors<EventValues>;
}) {
  const errorId = (name: keyof EventValues) => `${idPrefix}-${name}-error`;
  const a11y = (name: keyof EventValues) => ({
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? errorId(name) : undefined,
  });
  const message = (name: keyof EventValues) =>
    errors[name]?.message && (
      <p id={errorId(name)} role="alert" className="text-sm text-error">
        {errors[name]?.message}
      </p>
    );
  return (
    <>
      <label htmlFor={`${idPrefix}-title`} className="block text-sm">
        Tên sự kiện
      </label>
      <input
        id={`${idPrefix}-title`}
        className={inputClass}
        maxLength={255}
        placeholder="Tên sự kiện"
        {...a11y('title')}
        {...register('title')}
      />
      {message('title')}
      <label htmlFor={`${idPrefix}-start`} className="block text-sm">
        Thời gian bắt đầu
      </label>
      <input
        id={`${idPrefix}-start`}
        className={inputClass}
        type="datetime-local"
        {...a11y('start')}
        {...register('start')}
      />
      {message('start')}
      <label htmlFor={`${idPrefix}-end`} className="block text-sm">
        Thời gian kết thúc (không bắt buộc)
      </label>
      <input
        id={`${idPrefix}-end`}
        className={inputClass}
        type="datetime-local"
        {...a11y('end')}
        {...register('end')}
      />
      {message('end')}
      <label htmlFor={`${idPrefix}-location`} className="block text-sm">
        Địa điểm
      </label>
      <input
        id={`${idPrefix}-location`}
        className={inputClass}
        maxLength={255}
        {...a11y('location')}
        {...register('location')}
      />
      {message('location')}
      <label htmlFor={`${idPrefix}-description`} className="block text-sm">
        Mô tả
      </label>
      <textarea
        id={`${idPrefix}-description`}
        className={inputClass}
        rows={3}
        maxLength={5000}
        {...a11y('description')}
        {...register('description')}
      />
      {message('description')}
    </>
  );
}

function Participants({
  eventId,
  familyId,
  canManage,
  canManageAttendance,
}: {
  eventId: string;
  familyId: string;
  canManage: boolean;
  canManageAttendance: boolean;
}) {
  const [filter, setFilter] = useState<RsvpStatus | ''>('');
  const [personId, setPersonId] = useState('');
  const cache = useQueryClient();
  const [confirm, confirmDialog] = useConfirm();
  const refresh = () => Promise.all([
    cache.invalidateQueries({ queryKey: ['event-participants', eventId] }),
    cache.invalidateQueries({ queryKey: ['events'] }),
  ]);
  // UC-EVT-03, BR-EVT-03: chỉ thêm được người đã có tài khoản; người đã có trong danh sách trả 409 CONFLICT_001.
  const add = useMutation({
    mutationFn: async () => {
      const person = await cache.fetchQuery({ queryKey: ['person', personId], queryFn: () => genealogyApi.person(personId) });
      return eventsApi.addParticipant(eventId, person.userId!);
    },
    onSuccess: async () => {
      setPersonId('');
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (participantId: string) => eventsApi.removeParticipant(participantId),
    onSuccess: () => {
      add.reset();
      return refresh();
    },
  });
  const addError = add.error instanceof ApiError && add.error.code === 'CONFLICT_001'
    ? 'Người này đã có trong danh sách tham dự.' : errorText(add.error);
  const query = useInfiniteQuery({
    queryKey: ['event-participants', eventId, filter],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => eventsApi.participants(eventId, pageParam, filter || undefined),
    getNextPageParam: (last) =>
      (last.meta.page + 1) * last.meta.size < last.meta.total ? last.meta.page + 1 : undefined,
  });
  const updateAttendance = useMutation({
    mutationFn: ({ participantId, attended }: { participantId: string; attended: boolean }) =>
      eventsApi.updateAttendance(eventId, participantId, attended),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['event-participants', eventId] }),
  });
  const people = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className="mt-4 rounded-lg bg-surface-muted p-3" aria-label="Danh sách người tham dự">
      <label htmlFor={'filter-' + eventId} className="block text-sm font-medium">
        Lọc người tham dự
      </label>
      <select
        id={'filter-' + eventId}
        className={inputClass}
        value={filter}
        onChange={(e) => setFilter(e.target.value as RsvpStatus | '')}
      >
        <option value="">Tất cả trạng thái</option>
        {Object.entries(statusNames).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {canManage && (
        <form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); if (personId) add.mutate(); }}>
          <PersonPicker label="Thêm người tham dự" familyId={familyId} value={personId} onChange={setPersonId}
            optionDisabled={(p) => !p.userId} />
          <p className="text-sm text-text-secondary">Chỉ chọn được người đã có tài khoản; người được thêm mặc định ở trạng thái “Có thể”.</p>
          <Button type="submit" fullWidth={false} loading={add.isPending} disabled={!personId}>Thêm</Button>
          {add.isError && <p role="alert" className="text-error">{addError}</p>}
        </form>
      )}
      {query.isPending && <p className="mt-2 text-sm">Đang tải danh sách...</p>}
      {query.isError && (
        <div role="alert" className="mt-2 space-y-2">
          <p className="break-words text-error">{errorText(query.error)}</p>
          <Button variant="secondary" fullWidth={false} onClick={() => void query.refetch()}>Thử lại</Button>
        </div>
      )}
      <ul className="mt-2 space-y-2">
        {people.map((person) => (
          <li key={person.id} className="flex flex-wrap justify-between gap-2 text-sm">
            <span className="min-w-0 break-words">{person.displayName}</span>
            <span className="text-text-secondary">
              {statusNames[person.rsvpStatus]}
              {canManageAttendance && person.attendedAt && ' · Đã điểm danh'}
            </span>
            {canManageAttendance && (
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(person.attendedAt)}
                  disabled={updateAttendance.isPending}
                  onChange={(event) =>
                    updateAttendance.mutate({
                      participantId: person.id,
                      attended: event.target.checked,
                    })
                  }
                />
                Đã có mặt
              </label>
            )}
            {canManage && (
              <Button variant="secondary" fullWidth={false} disabled={remove.isPending}
                onClick={async () => {
                  if (await confirm({
                    title: 'Gỡ người tham dự?',
                    message: `${person.displayName} sẽ bị gỡ khỏi danh sách người tham dự của sự kiện này.`,
                    confirmText: 'Gỡ', danger: true,
                  })) remove.mutate(person.id);
                }}>
                Gỡ
              </Button>
            )}
          </li>
        ))}
      </ul>
      {remove.isError && (
        <p role="alert" className="mt-2 text-error">
          {errorText(remove.error)}
        </p>
      )}
      {updateAttendance.isError && (
        <p role="alert" className="mt-2 text-error">
          {errorText(updateAttendance.error)}
        </p>
      )}
      {!query.isPending && !query.isError && people.length === 0 && (
        <p className="mt-2 text-sm text-text-secondary">Chưa có người tham dự.</p>
      )}
      {query.hasNextPage && (
        <Button
          variant="secondary"
          loading={query.isFetchingNextPage}
          onClick={() => query.fetchNextPage()}
        >
          Xem thêm
        </Button>
      )}
      {confirmDialog}
    </section>
  );
}

type ScopeCheck = (branchId?: string | null) => boolean;

function EventCard({ event, userId, canScope }: { event: Event; userId?: string; canScope: ScopeCheck }) {
  const cache = useQueryClient();
  const [showParticipants, setShowParticipants] = useState(false);
  const [editing, setEditing] = useState(false);
  const editForm = useForm<EventValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: {
      title: event.title,
      description: event.description ?? '',
      start: localDateTime(event.startAt),
      end: event.endAt ? localDateTime(event.endAt) : '',
      location: event.location ?? '',
    },
  });
  // Ẩn Sửa/Hủy với sự kiện ngoài phạm vi quản lý (BR-EVT-01) thay vì để bấm rồi bị 403.
  const canManage = event.createdBy === userId || canScope(event.branchId);
  const started = new Date(event.startAt).getTime() <= Date.now();
  const refresh = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ['events'] }),
      cache.invalidateQueries({ queryKey: ['event-participants', event.id] }),
    ]);
  };
  const rsvp = useMutation({
    mutationFn: (status: RsvpStatus) => eventsApi.rsvp(event.id, status),
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: (values: EventValues) =>
      eventsApi.update(event.id, {
        title: values.title,
        description: values.description,
        startAt: iso(values.start)!,
        endAt: iso(values.end) ?? null,
        location: values.location,
      }),
    onSuccess: async () => {
      setEditing(false);
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: () => eventsApi.remove(event.id),
    onSuccess: refresh,
  });

  const [confirm, confirmDialog] = useConfirm();
  return (
    <article className="min-w-0 space-y-3 rounded-xl border border-border bg-surface p-4 shadow-sm md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words font-semibold">{event.title}</h3>
          <p className="text-sm text-text-secondary">Bắt đầu: {formatTime(event.startAt)}</p>
          {event.endAt && (
            <p className="text-sm text-text-secondary">Kết thúc: {formatTime(event.endAt)}</p>
          )}
          {event.location && (
            <p className="break-words text-sm text-text-secondary">Địa điểm: {event.location}</p>
          )}
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" fullWidth={false} onClick={() => setEditing(!editing)}>
              Sửa
            </Button>
            <Button
              variant="danger"
              fullWidth={false}
              loading={remove.isPending}
              onClick={async () => {
                if (await confirm({ title: 'Hủy sự kiện?', message: `Sự kiện “${event.title}” sẽ bị hủy.`, confirmText: 'Hủy sự kiện', danger: true })) remove.mutate();
              }}
            >
              Hủy sự kiện
            </Button>
          </div>
        )}
      </div>
      {event.description && <p className="whitespace-pre-wrap break-words">{event.description}</p>}
      {editing && (
        <form
          className="space-y-2"
          noValidate
          onSubmit={editForm.handleSubmit((values) => update.mutate(values))}
        >
          <EventFields
            idPrefix={'edit-' + event.id}
            register={editForm.register}
            errors={editForm.formState.errors}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" fullWidth={false} loading={update.isPending}>
              Lưu
            </Button>
            <Button variant="secondary" fullWidth={false} onClick={() => setEditing(false)}>
              Đóng
            </Button>
          </div>
          {update.isError && (
            <p role="alert" className="text-error">
              {errorText(update.error)}
            </p>
          )}
        </form>
      )}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Phản hồi tham dự">
        {(Object.entries(statusNames) as [RsvpStatus, string][]).map(([status, label]) => (
          <button
            key={status}
            type="button"
            disabled={started || rsvp.isPending}
            aria-pressed={event.myRsvpStatus === status}
            className={
              'min-h-11 rounded-full border px-3 py-2 text-sm disabled:opacity-60 ' +
              (event.myRsvpStatus === status
                ? 'border-primary bg-surface-muted font-semibold'
                : 'border-border')
            }
            onClick={() => rsvp.mutate(status)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-sm text-text-secondary">
        Tham dự: {event.rsvpCounts.going} · Không: {event.rsvpCounts.notGoing} · Có thể:{' '}
        {event.rsvpCounts.maybe}
      </p>
      {started && (
        <p className="text-sm text-text-secondary">Sự kiện đã bắt đầu, không thể thay đổi RSVP.</p>
      )}
      {rsvp.isError && (
        <p role="alert" className="text-error">
          {errorText(rsvp.error)}
        </p>
      )}
      {remove.isError && (
        <p role="alert" className="text-error">
          {errorText(remove.error)}
        </p>
      )}
      <button
        type="button"
        className="min-h-11 text-sm underline"
        onClick={() => setShowParticipants(!showParticipants)}
      >
        {showParticipants ? 'Ẩn người tham dự' : 'Xem danh sách người tham dự'}
      </button>
      {showParticipants && <Participants eventId={event.id} familyId={event.familyId} canManage={canManage}
        canManageAttendance={canScope(event.branchId)} />}
      <EventGallery eventId={event.id} canDelete={canManage} />
      {confirmDialog}
    </article>
  );
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const ymd = (date: Date) => date.toISOString().slice(0, 10);

/** Ô của lưới tháng, tuần bắt đầu Thứ Hai (học từ big-calendar helpers.ts getCalendarCells, chỉ dùng Date). */
function monthCells(year: number, month: number) {
  const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => {
    const date = new Date(Date.UTC(year, month, 1 - offset + i));
    return { key: ymd(date), day: date.getUTCDate(), inMonth: date.getUTCMonth() === month };
  });
}

/** Lấy hết sự kiện trong khoảng: API trả 20 sự kiện mỗi trang. */
async function eventsBetween(from: string, to: string, familyId?: string) {
  const all: Event[] = [];
  for (let page = 0; ; page++) {
    const result = await eventsApi.list(page, from, to, familyId);
    all.push(...result.items);
    if ((page + 1) * result.meta.size >= result.meta.total) return all;
  }
}

/** Xem sự kiện theo lịch tháng (GET /events?from&to có sẵn); bấm một ngày để xem và phản hồi sự kiện ngày đó. */
function MonthCalendar({ familyId, userId, canScope }: { familyId?: string; userId?: string; canScope: ScopeCheck }) {
  const today = localDateTime(new Date().toISOString()).slice(0, 10);
  const thisMonth = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 };
  const [shown, setShown] = useState(thisMonth);
  const [day, setDay] = useState(today);
  const cells = monthCells(shown.year, shown.month);
  const afterLast = ymd(new Date(Date.parse(cells[cells.length - 1].key) + 24 * 60 * 60 * 1000));
  const from = iso(`${cells[0].key}T00:00`) ?? '';
  const to = iso(`${afterLast}T00:00`) ?? '';
  const events = useQuery({
    queryKey: ['events', 'month', from, familyId ?? 'own'],
    queryFn: () => eventsBetween(from, to, familyId),
  });
  const byDay = new Map<string, Event[]>();
  events.data?.forEach((event) => {
    const key = localDateTime(event.startAt).slice(0, 10);
    byDay.set(key, [...(byDay.get(key) ?? []), event]);
  });
  const move = (delta: number) => setShown(({ year, month }) => {
    const date = new Date(Date.UTC(year, month + delta, 1));
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
  });
  const dayEvents = byDay.get(day) ?? [];
  const dayTitle = new Date(`${day}T12:00:00+07:00`).toLocaleDateString('vi-VN', {
    timeZone: FAMILY_TIME_ZONE, weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric',
  });
  // Tên class viết đủ để Tailwind sinh ra được.
  const going = (event: Event) => event.myRsvpStatus === 'GOING';
  return (
    <section aria-label="Lịch tháng" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" fullWidth={false} aria-label="Tháng trước" onClick={() => move(-1)}>‹</Button>
        <h2 className="min-w-[9rem] text-center font-semibold">Tháng {shown.month + 1}/{shown.year}</h2>
        <Button variant="secondary" fullWidth={false} aria-label="Tháng sau" onClick={() => move(1)}>›</Button>
        <Button variant="secondary" fullWidth={false} onClick={() => { setShown(thisMonth); setDay(today); }}>Hôm nay</Button>
        {events.isFetching && <span className="text-caption text-text-secondary">Đang tải...</span>}
      </div>
      {events.isError && (
        <div role="alert" className="space-y-2">
          <p className="break-words text-error">{errorText(events.error)}</p>
          <Button variant="secondary" fullWidth={false} onClick={() => void events.refetch()}>Thử lại</Button>
        </div>
      )}
      <div className="grid grid-cols-7 overflow-hidden rounded-card border-l border-t border-border bg-surface">
        {WEEKDAYS.map((name) => (
          <div key={name} className="border-b border-r border-border py-2 text-center text-caption font-semibold text-text-secondary">
            {name}
          </div>
        ))}
        {cells.map((cell) => {
          const list = byDay.get(cell.key) ?? [];
          const chosen = cell.key === day;
          return (
            <button key={cell.key} type="button" aria-pressed={chosen} onClick={() => setDay(cell.key)}
              aria-label={`Ngày ${cell.day}/${Number(cell.key.slice(5, 7))}: ${list.length ? `${list.length} sự kiện` : 'không có sự kiện'}`}
              className={`flex min-h-16 min-w-0 flex-col items-start gap-1 border-b border-r border-border p-1 text-left hover:bg-surface-muted md:min-h-24 ${
                cell.inMonth ? '' : 'bg-surface-muted text-text-secondary'} ${chosen ? 'outline outline-2 -outline-offset-2 outline-info' : ''}`}>
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-caption font-semibold ${
                cell.key === today ? 'bg-primary text-cream-on-dark' : ''}`}>{cell.day}</span>
              {/* Màn hẹp chỉ hiện chấm; từ 768px hiện tên, tối đa 3 sự kiện mỗi ô (big-calendar day-cell.tsx). */}
              <span className="flex flex-wrap gap-1 md:hidden">
                {list.slice(0, 3).map((event) => (
                  <span key={event.id} className={`h-2 w-2 rounded-full ${going(event) ? 'bg-success' : 'bg-info'}`} />
                ))}
              </span>
              {list.slice(0, 3).map((event) => (
                <span key={event.id}
                  className={`hidden w-full truncate rounded-control px-1 text-caption md:block ${going(event) ? 'bg-success-soft' : 'bg-info-soft'}`}>
                  {event.title}
                </span>
              ))}
              {list.length > 3 && <span className="text-caption font-semibold text-text-secondary">+{list.length - 3}</span>}
            </button>
          );
        })}
      </div>
      <ul aria-label="Chú giải" className="flex flex-wrap gap-4 text-caption text-text-secondary">
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-full bg-success" />Bạn đã báo tham dự</li>
        <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-full bg-info" />Sự kiện khác</li>
      </ul>
      <h3 className="font-semibold first-letter:uppercase">{dayTitle}</h3>
      {!events.isPending && dayEvents.length === 0 && (
        <p className="rounded-lg bg-surface p-5 text-text-secondary">Không có sự kiện trong ngày này.</p>
      )}
      {dayEvents.map((event) => <EventCard key={event.id} event={event} userId={userId} canScope={canScope} />)}
    </section>
  );
}

export default function EventsPage() {
  const cache = useQueryClient();
  const [tab, setTab] = useState<'UPCOMING' | 'PAST'>('UPCOMING');
  const [view, setView] = useState<'list' | 'month'>('list');
  const [cutoff, setCutoff] = useState(() => new Date().toISOString());
  const adminFamily = useAdminFamily() ?? ''; // gia đình chung chọn ở header (SCRUM-118)
  const createForm = useForm<EventValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: emptyEvent,
  });
  const membership = useQuery({ queryKey: ['me-membership'], queryFn: eventsApi.membership });
  const me = useQuery({ queryKey: ['me-user'], queryFn: eventsApi.me });
  const systemAdmin = me.data?.roles.includes('SYSTEM_ADMIN') ?? false;
  const canScope = useBranchScope();
  const familyId = systemAdmin ? adminFamily.trim() : undefined;
  const ready = systemAdmin ? Boolean(familyId) : membership.data?.status === 'APPROVED';
  const feed = useInfiniteQuery({
    queryKey: ['events', tab, cutoff, familyId ?? 'own'],
    enabled: ready,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      eventsApi.list(
        pageParam,
        tab === 'UPCOMING' ? cutoff : undefined,
        tab === 'PAST' ? cutoff : undefined,
        familyId,
      ),
    getNextPageParam: (last) =>
      (last.meta.page + 1) * last.meta.size < last.meta.total ? last.meta.page + 1 : undefined,
  });
  const create = useMutation({
    mutationFn: (values: EventValues) => {
      const body: EventRequest = {
        title: values.title,
        startAt: iso(values.start)!,
        ...(values.description ? { description: values.description } : {}),
        ...(values.end ? { endAt: iso(values.end) } : {}),
        ...(values.location ? { location: values.location } : {}),
      };
      return eventsApi.create(body, familyId);
    },
    onSuccess: async () => {
      createForm.reset(emptyEvent);
      setCutoff(new Date().toISOString());
      await cache.invalidateQueries({ queryKey: ['events'] });
    },
  });
  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <main className="mx-auto max-w-3xl min-w-0 space-y-6 px-3 py-6 md:px-4 md:py-8">
      <header>
        <h1 className="text-page-title">Sự kiện gia đình</h1>
        <p className="mt-1 text-text-secondary">
          Tạo sự kiện, phản hồi tham dự và xem danh sách người tham dự.
        </p>
      </header>
      {(membership.isPending || me.isPending) && <p>Đang kiểm tra quyền thành viên...</p>}
      {(membership.isError || me.isError) && (
        <div role="alert" className="space-y-2">
          <p className="break-words text-error">{errorText(membership.error || me.error)}</p>
          <Button variant="secondary" fullWidth={false} onClick={() => {
            void membership.refetch();
            void me.refetch();
          }}>Thử lại</Button>
        </div>
      )}
      {!systemAdmin && membership.data && membership.data.status !== 'APPROVED' && (
        <p>Bạn cần được xác minh thành viên để xem sự kiện.</p>
      )}
      {systemAdmin && (
        <div className="rounded-lg border border-border bg-surface p-4">
          <AdminFamilyPicker />
        </div>
      )}
      {ready && (
        <>
          <form
            className="space-y-3 rounded-xl border border-border bg-surface p-4 md:p-5"
            noValidate
            onSubmit={createForm.handleSubmit((values) => create.mutate(values))}
          >
            <h2 className="font-semibold">Tạo sự kiện</h2>
            <EventFields
              idPrefix="event"
              register={createForm.register}
              errors={createForm.formState.errors}
            />
            <Button type="submit" fullWidth={false} loading={create.isPending}>
              Tạo sự kiện
            </Button>
            {create.isError && (
              <p role="alert" className="text-error">
                {errorText(create.error)}
              </p>
            )}
          </form>
          <div role="group" aria-label="Cách xem sự kiện" className="inline-flex overflow-hidden rounded-control border border-border-strong">
            {([['list', 'Danh sách'], ['month', 'Lịch tháng']] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}
                className={`min-h-11 px-4 text-label focus-visible:outline-2 focus-visible:outline-info ${
                  view === value ? 'bg-primary text-cream-on-dark' : 'bg-surface text-text-primary hover:bg-surface-muted'}`}>
                {label}
              </button>
            ))}
          </div>
          {view === 'month' && <MonthCalendar familyId={familyId} userId={me.data?.id} canScope={canScope} />}
          {view === 'list' && (<>
          <nav aria-label="Lọc sự kiện" className="flex flex-wrap border-b border-border">
            {(
              [
                { value: 'UPCOMING', label: 'Sắp tới' },
                { value: 'PAST', label: 'Đã qua' },
              ] as const
            ).map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-current={tab === value ? 'page' : undefined}
                className={
                  'border-b-2 px-4 py-3 font-medium ' +
                  (tab === value
                    ? 'border-primary text-primary'
                    : 'border-transparent text-text-secondary')
                }
                onClick={() => {
                  setTab(value);
                  setCutoff(new Date().toISOString());
                }}
              >
                {label}
              </button>
            ))}
          </nav>
          <section className="space-y-4" aria-label="Danh sách sự kiện">
            {feed.isPending && <p>Đang tải sự kiện...</p>}
            {feed.isError && (
              <div role="alert" className="space-y-2">
                <p className="break-words text-error">{errorText(feed.error)}</p>
                <Button variant="secondary" fullWidth={false} onClick={() => void feed.refetch()}>Thử lại</Button>
              </div>
            )}
            {!feed.isPending && !feed.isError && items.length === 0 && (
              <p className="rounded-lg bg-surface p-5 text-text-secondary">Chưa có sự kiện.</p>
            )}
            {items.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                userId={me.data?.id}
                canScope={canScope}
              />
            ))}
            {feed.hasNextPage && (
              <Button
                variant="secondary"
                loading={feed.isFetchingNextPage}
                onClick={() => feed.fetchNextPage()}
              >
                Xem thêm
              </Button>
            )}
          </section>
          </>)}
        </>
      )}
    </main>
  );
}
