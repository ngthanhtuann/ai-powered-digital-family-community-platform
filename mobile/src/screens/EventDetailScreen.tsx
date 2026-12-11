import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { ErrorPanel, formatWhen, MediaGallery, nextPage } from '../components/community-ui';
import { confirmAction, ErrorText, Select } from '../components/form-ui';
import { PersonAvatar } from '../components/genealogy-ui';
import { Button, Card, Loading, Notice, Screen, TextField } from '../components/ui';
import type { RootStackParamList } from '../navigation/types';
import {
  eventManageApi,
  eventsApi,
  RSVP_LABEL,
  type EventMedia,
  type EventRsvp,
  type Participant,
} from '../services/events';
import { ApiError } from '../services/api';
import { genealogyApi } from '../services/genealogy';
import { useBranchScope, useFamilyScope } from '../session/FamilyScope';
import { colors, text } from '../theme';
import { AttendanceToggle, EventManagePanel, EventPhotoUpload } from './ContentManageScreens';

const RSVP: { value: EventRsvp; title: string }[] = [
  { value: 'GOING', title: 'Tham dự' },
  { value: 'NOT_GOING', title: 'Không' },
  { value: 'MAYBE', title: 'Có thể' },
];

/** UC-EVT-03: người tạo hoặc người quản lý thêm người tham dự (chỉ người đã có tài khoản), như web. */
function ParticipantAdder({ eventId, familyId }: { eventId: string; familyId: string }) {
  const qc = useQueryClient();
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);
  const persons = useQuery({
    queryKey: ['persons', familyId, q],
    queryFn: () => genealogyApi.persons(familyId, q),
    enabled: q.length > 0,
  });
  const add = useMutation({
    mutationFn: (userId: string) => eventManageApi.addParticipant(eventId, userId),
    onSuccess: () => {
      setInput('');
      qc.invalidateQueries({ queryKey: ['participants', eventId] });
      qc.invalidateQueries({ queryKey: ['event', eventId] });
      qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
  const conflict = add.error instanceof ApiError && add.error.code === 'CONFLICT_001';
  return (
    <View style={{ gap: 8 }}>
      <TextField
        label="Thêm người tham dự"
        value={input}
        onChangeText={setInput}
        placeholder="Gõ họ tên để tìm"
      />
      <Text style={[text.caption, { color: colors.textSecondary }]}>
        Chỉ chọn được người đã có tài khoản; người được thêm mặc định ở trạng thái “Có thể”.
      </Text>
      {persons.isFetching ? <Loading label="Đang tìm..." /> : null}
      {q && persons.data?.items.length === 0 ? (
        <Text style={[text.body, { color: colors.textSecondary }]}>Không tìm thấy ai.</Text>
      ) : null}
      {q
        ? persons.data?.items.slice(0, 6).map((p) => (
            <View
              key={p.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                opacity: p.userId ? 1 : 0.5,
              }}
            >
              <PersonAvatar name={p.fullName} gender={p.gender} mediaId={p.avatarMediaId} />
              <View style={{ flex: 1 }}>
                <Text style={[text.label, { color: colors.textPrimary }]}>{p.fullName}</Text>
                {!p.userId ? (
                  <Text style={[text.caption, { color: colors.textSecondary }]}>
                    Chưa có tài khoản
                  </Text>
                ) : null}
              </View>
              {p.userId ? (
                <Button
                  title="Thêm"
                  variant="secondary"
                  loading={add.isPending && add.variables === p.userId}
                  onPress={() => add.mutate(p.userId!)}
                />
              ) : null}
            </View>
          ))
        : null}
      {conflict ? (
        <Text accessibilityRole="alert" style={[text.body, { color: colors.error }]}>
          Người này đã có trong danh sách tham dự.
        </Text>
      ) : (
        <ErrorText error={add.error} />
      )}
    </View>
  );
}

export function EventDetailScreen() {
  const { eventId } = useRoute<RouteProp<RootStackParamList, 'EventDetail'>>().params;
  const qc = useQueryClient();
  const scope = useFamilyScope();
  const canScope = useBranchScope();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [notice, setNotice] = useState<string | null>(null);
  const [referenceNow, setReferenceNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setReferenceNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const event = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => eventsApi.detail(eventId),
  });
  // BR-EVT-03: lọc người tham dự theo trạng thái RSVP.
  const [rsvpFilter, setRsvpFilter] = useState<EventRsvp | ''>('');
  const participants = useInfiniteQuery({
    queryKey: ['participants', eventId, rsvpFilter],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      eventManageApi.participants(eventId, pageParam, rsvpFilter || undefined),
    getNextPageParam: nextPage<Participant>,
  });
  const photos = useInfiniteQuery({
    queryKey: ['event-media', eventId],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => eventsApi.media(eventId, pageParam),
    getNextPageParam: nextPage<EventMedia>,
  });
  const people = useMemo(
    () => participants.data?.pages.flatMap((p) => p.items) ?? [],
    [participants.data],
  );
  const gallery = useMemo(() => photos.data?.pages.flatMap((p) => p.items) ?? [], [photos.data]);
  const rsvp = useMutation({
    mutationFn: (value: EventRsvp) => eventsApi.rsvp(eventId, value),
    onSuccess: () => {
      setNotice(null);
      qc.invalidateQueries({ queryKey: ['event', eventId] });
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['participants', eventId] });
    },
    onError: (error) => setNotice(error.message),
  });
  const removeParticipant = useMutation({
    mutationFn: (participantId: string) => eventManageApi.removeParticipant(participantId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['participants', eventId] });
      qc.invalidateQueries({ queryKey: ['event', eventId] });
      qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
  const canManage =
    event.isSuccess && (event.data.createdBy === scope.userId || canScope(event.data.branchId));
  const canAttend = event.isSuccess && canScope(event.data.branchId);

  return (
    <Screen>
      {event.isPending ? (
        <Loading />
      ) : event.isError ? (
        <ErrorPanel error={event.error} retry={() => event.refetch()} />
      ) : (
        <Card title={event.data.title}>
          <Text style={[text.label, { color: colors.primary }]}>
            Bắt đầu: {formatWhen(event.data.startAt)}
          </Text>
          {event.data.endAt ? (
            <Text style={[text.body, { color: colors.textSecondary }]}>
              Kết thúc: {formatWhen(event.data.endAt)}
            </Text>
          ) : null}
          {event.data.location ? (
            <Text style={[text.body, { color: colors.textSecondary }]}>
              Địa điểm: {event.data.location}
            </Text>
          ) : null}
          {event.data.description ? (
            <Text style={[text.body, { color: colors.textPrimary }]}>{event.data.description}</Text>
          ) : null}
          <Text style={[text.label, { color: colors.textPrimary }]}>
            Phản hồi của bạn:{' '}
            {event.data.myRsvpStatus ? RSVP_LABEL[event.data.myRsvpStatus] : 'Chưa chọn'}
          </Text>
          <Text style={[text.caption, { color: colors.textSecondary }]}>
            Tham dự: {event.data.rsvpCounts.going} · Không: {event.data.rsvpCounts.notGoing} · Có
            thể: {event.data.rsvpCounts.maybe}
          </Text>
          {new Date(event.data.startAt).getTime() > referenceNow ? (
            <View style={{ gap: 8 }}>
              {RSVP.map(({ value, title }) => (
                <Button
                  key={value}
                  title={`${event.data.myRsvpStatus === value ? '✓ ' : ''}${title}`}
                  variant="secondary"
                  disabled={rsvp.isPending}
                  onPress={() => rsvp.mutate(value)}
                />
              ))}
            </View>
          ) : (
            <Text style={[text.caption, { color: colors.textSecondary }]}>
              Sự kiện đã bắt đầu, không thể đổi RSVP.
            </Text>
          )}
          {notice ? (
            <Notice variant="error" title="Không cập nhật được RSVP" message={notice} />
          ) : null}
          <EventManagePanel
            event={event.data}
            stack={navigation}
            onDeleted={() => navigation.goBack()}
          />
        </Card>
      )}

      <Card title="Người tham dự">
        {canManage && event.data ? (
          <ParticipantAdder eventId={eventId} familyId={event.data.familyId} />
        ) : null}
        <Select
          label="Lọc theo phản hồi"
          value={rsvpFilter}
          onChange={setRsvpFilter}
          options={[
            { value: '' as const, label: 'Tất cả' },
            ...RSVP.map((r) => ({ value: r.value, label: r.title })),
          ]}
        />
        {participants.isPending ? (
          <Loading />
        ) : participants.isError ? (
          <ErrorPanel error={participants.error} retry={() => participants.refetch()} />
        ) : people.length === 0 ? (
          <Text style={[text.body, { color: colors.textSecondary }]}>Chưa có phản hồi RSVP.</Text>
        ) : (
          people.map((p) => (
            <View
              key={p.id}
              style={{ borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 8 }}
            >
              <Text style={[text.body, { color: colors.textPrimary }]}>
                {p.displayName ?? 'Thành viên'} — {RSVP_LABEL[p.rsvpStatus]}
                {p.attendedAt ? ' · Đã điểm danh' : ''}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <AttendanceToggle eventId={eventId} participant={p} allowed={canAttend} />
                </View>
                {canManage ? (
                  <Button
                    title="Gỡ"
                    variant="secondary"
                    disabled={removeParticipant.isPending}
                    onPress={() =>
                      confirmAction(
                        'Gỡ người tham dự?',
                        `${p.displayName ?? 'Người này'} sẽ bị gỡ khỏi danh sách người tham dự của sự kiện này.`,
                        () => removeParticipant.mutate(p.id),
                        'Gỡ',
                      )
                    }
                  />
                ) : null}
              </View>
            </View>
          ))
        )}
        <ErrorText error={removeParticipant.error} />
        {participants.hasNextPage ? (
          <Button
            title="Tải thêm người tham dự"
            variant="secondary"
            loading={participants.isFetchingNextPage}
            onPress={() => participants.fetchNextPage()}
          />
        ) : null}
      </Card>

      <Card title="Thư viện ảnh sự kiện">
        <EventPhotoUpload eventId={eventId} />
        {photos.isPending ? (
          <Loading />
        ) : photos.isError ? (
          <ErrorPanel error={photos.error} retry={() => photos.refetch()} />
        ) : gallery.length === 0 ? (
          <Text style={[text.body, { color: colors.textSecondary }]}>Chưa có ảnh sự kiện.</Text>
        ) : (
          <MediaGallery media={gallery} />
        )}
        {photos.hasNextPage ? (
          <Button
            title="Tải thêm ảnh"
            variant="secondary"
            loading={photos.isFetchingNextPage}
            onPress={() => photos.fetchNextPage()}
          />
        ) : null}
      </Card>
    </Screen>
  );
}
