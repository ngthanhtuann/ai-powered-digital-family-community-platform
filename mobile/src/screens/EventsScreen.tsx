import type { DrawerNavigationProp } from '@react-navigation/drawer';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import {
  EmptyPanel,
  ErrorPanel,
  formatWhen,
  ListLoadingMore,
  nextPage,
} from '../components/community-ui';
import { AdminFamilyPicker } from '../components/AdminFamilyPicker';
import { Segmented } from '../components/form-ui';
import { Button, Card, Loading } from '../components/ui';
import type { AppDrawerParamList, RootStackParamList } from '../navigation/types';
import { eventsApi, RSVP_LABEL, type Event } from '../services/events';
import { useFamilyScope } from '../session/FamilyScope';
import { colors, radius, spacing, text } from '../theme';

type Period = 'upcoming' | 'past';
type View_ = 'list' | 'month';

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const DAY_MS = 24 * 60 * 60 * 1000;
/** Ngày theo giờ Việt Nam (UTC+7, giờ của dòng họ như web) dạng YYYY-MM-DD. */
const vnDay = (iso: string) =>
  new Date(Date.parse(iso) + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
const startOfVnDay = (day: string) => `${day}T00:00:00+07:00`;

/** Ô của lưới tháng, tuần bắt đầu Thứ Hai (như monthCells của web). */
function monthCells(year: number, month: number) {
  const offset = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => {
    const date = new Date(Date.UTC(year, month, 1 - offset + i));
    return {
      key: date.toISOString().slice(0, 10),
      day: date.getUTCDate(),
      inMonth: date.getUTCMonth() === month,
    };
  });
}

/** Lấy hết sự kiện trong khoảng (API phân trang). */
async function eventsBetween(from: string, to: string, familyId?: string) {
  const all: Event[] = [];
  for (let page = 0; ; page++) {
    const result = await eventsApi.between(page, from, to, familyId);
    all.push(...result.items);
    if (result.items.length === 0 || (page + 1) * result.meta.size >= result.meta.total) return all;
  }
}

function EventCard({ item, onOpen }: { item: Event; onOpen: (id: string) => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Xem sự kiện ${item.title}`}
      onPress={() => onOpen(item.id)}
    >
      <Card title={item.title}>
        <Text style={[text.label, { color: colors.primary }]}>{formatWhen(item.startAt)}</Text>
        {item.location ? (
          <Text style={[text.body, { color: colors.textSecondary }]}>
            Địa điểm: {item.location}
          </Text>
        ) : null}
        {item.description ? (
          <Text style={[text.body, { color: colors.textPrimary }]} numberOfLines={3}>
            {item.description}
          </Text>
        ) : null}
        <Text style={[text.caption, { color: colors.textSecondary }]}>
          Tham dự: {item.rsvpCounts.going} · Có thể: {item.rsvpCounts.maybe} · Không:{' '}
          {item.rsvpCounts.notGoing}
        </Text>
        <Text style={[text.label, { color: colors.primary }]}>
          {item.myRsvpStatus
            ? `Phản hồi của bạn: ${RSVP_LABEL[item.myRsvpStatus]}`
            : 'Xem chi tiết / RSVP'}
        </Text>
      </Card>
    </Pressable>
  );
}

/** Xem sự kiện theo lịch tháng như web; bấm một ngày để xem sự kiện ngày đó. */
function MonthCalendar({ familyId, onOpen }: { familyId?: string; onOpen: (id: string) => void }) {
  const today = vnDay(new Date().toISOString());
  const thisMonth = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 };
  const [shown, setShown] = useState(thisMonth);
  const [day, setDay] = useState(today);
  const cells = monthCells(shown.year, shown.month);
  const from = startOfVnDay(cells[0].key);
  const to = startOfVnDay(
    new Date(Date.parse(cells[cells.length - 1].key) + DAY_MS).toISOString().slice(0, 10),
  );
  const events = useQuery({
    queryKey: ['events', 'month', from, familyId ?? 'own'],
    queryFn: () => eventsBetween(from, to, familyId),
  });
  const byDay = new Map<string, Event[]>();
  events.data?.forEach((e) => {
    const key = vnDay(e.startAt);
    byDay.set(key, [...(byDay.get(key) ?? []), e]);
  });
  const move = (delta: number) =>
    setShown(({ year, month }) => {
      const d = new Date(Date.UTC(year, month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  const dayEvents = byDay.get(day) ?? [];
  const dayTitle = new Date(`${day}T12:00:00+07:00`).toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  });
  const navButton = (label: string, a11y: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={{
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: colors.borderStrong,
        borderRadius: radius.control,
        backgroundColor: colors.surface,
      }}
    >
      <Text style={[text.label, { color: colors.textPrimary }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {navButton('‹', 'Tháng trước', () => move(-1))}
        <Text style={[text.label, { flex: 1, textAlign: 'center', color: colors.textPrimary }]}>
          Tháng {shown.month + 1}/{shown.year}
        </Text>
        {navButton('›', 'Tháng sau', () => move(1))}
        {navButton('Hôm nay', 'Về hôm nay', () => {
          setShown(thisMonth);
          setDay(today);
        })}
      </View>
      {events.isError ? <ErrorPanel error={events.error} retry={() => events.refetch()} /> : null}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          borderLeftWidth: 1,
          borderTopWidth: 1,
          borderColor: colors.border,
          borderRadius: radius.card,
          overflow: 'hidden',
          backgroundColor: colors.surface,
        }}
      >
        {WEEKDAYS.map((name) => (
          <View
            key={name}
            style={{
              width: `${100 / 7}%`,
              paddingVertical: 6,
              borderRightWidth: 1,
              borderBottomWidth: 1,
              borderColor: colors.border,
            }}
          >
            <Text
              style={[
                text.caption,
                { textAlign: 'center', fontWeight: '600', color: colors.textSecondary },
              ]}
            >
              {name}
            </Text>
          </View>
        ))}
        {cells.map((cell) => {
          const list = byDay.get(cell.key) ?? [];
          const chosen = cell.key === day;
          return (
            <Pressable
              key={cell.key}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              accessibilityLabel={`Ngày ${cell.day}/${Number(cell.key.slice(5, 7))}: ${
                list.length ? `${list.length} sự kiện` : 'không có sự kiện'
              }`}
              onPress={() => setDay(cell.key)}
              style={{
                width: `${100 / 7}%`,
                minHeight: 52,
                padding: 4,
                gap: 3,
                borderRightWidth: 1,
                borderBottomWidth: 1,
                borderColor: colors.border,
                backgroundColor: chosen
                  ? colors.infoSoft
                  : cell.inMonth
                    ? colors.surface
                    : colors.surfaceMuted,
              }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: cell.key === today ? colors.primary : 'transparent',
                }}
              >
                <Text
                  style={[
                    text.caption,
                    {
                      fontWeight: '600',
                      color:
                        cell.key === today
                          ? colors.creamOnDark
                          : cell.inMonth
                            ? colors.textPrimary
                            : colors.textSecondary,
                    },
                  ]}
                >
                  {cell.day}
                </Text>
              </View>
              {/* Màn hẹp chỉ hiện chấm như web: xanh lá là đã báo tham dự. */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
                {list.slice(0, 3).map((e) => (
                  <View
                    key={e.id}
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: e.myRsvpStatus === 'GOING' ? colors.success : colors.info,
                    }}
                  />
                ))}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        {(
          [
            [colors.success, 'Bạn đã báo tham dự'],
            [colors.info, 'Sự kiện khác'],
          ] as const
        ).map(([color, label]) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
            <Text style={[text.caption, { color: colors.textSecondary }]}>{label}</Text>
          </View>
        ))}
      </View>
      <Text style={[text.sectionTitle, { color: colors.textPrimary }]}>
        {dayTitle.charAt(0).toUpperCase() + dayTitle.slice(1)}
      </Text>
      {events.isPending ? <Loading /> : null}
      {!events.isPending && dayEvents.length === 0 ? (
        <EmptyPanel message="Không có sự kiện trong ngày này." />
      ) : null}
      {dayEvents.map((e) => (
        <EventCard key={e.id} item={e} onOpen={onOpen} />
      ))}
    </View>
  );
}

export function EventsScreen() {
  const drawer = useNavigation<DrawerNavigationProp<AppDrawerParamList>>();
  const scope = useFamilyScope();
  const [view, setView] = useState<View_>('list');
  const [period, setPeriod] = useState<Period>('upcoming');
  const [now, setNow] = useState(() => new Date().toISOString());
  // Quản trị hệ thống: gia đình đang xem (như AdminFamilyPicker của web); thành viên: gia đình của mình.
  const familyId = scope.familyParam;
  const events = useInfiniteQuery({
    queryKey: ['events', period, now, familyId],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => eventsApi.list(pageParam, period, now, familyId),
    getNextPageParam: nextPage<Event>,
    enabled: Boolean(scope.familyId) && view === 'list',
  });
  const items = useMemo(() => events.data?.pages.flatMap((p) => p.items) ?? [], [events.data]);
  const choosePeriod = (value: Period) => {
    setNow(new Date().toISOString());
    setPeriod(value);
  };
  const open = (eventId: string) =>
    drawer
      .getParent<NativeStackNavigationProp<RootStackParamList>>()
      ?.navigate('EventDetail', { eventId });

  const viewSwitch = scope.familyId ? (
    <Segmented
      label="Cách xem sự kiện"
      value={view}
      onChange={setView}
      options={[
        { value: 'list', label: 'Danh sách' },
        { value: 'month', label: 'Lịch tháng' },
      ]}
    />
  ) : null;
  if (view === 'month') {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.page, gap: 12 }}
      >
        {scope.isSystemAdmin ? <AdminFamilyPicker /> : null}
        {viewSwitch}
        {scope.familyId ? <MonthCalendar familyId={familyId} onOpen={open} /> : null}
      </ScrollView>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: spacing.page, gap: spacing.gap, flexGrow: 1 }}
        onRefresh={() => setNow(new Date().toISOString())}
        refreshing={events.isRefetching && !events.isFetchingNextPage}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (events.hasNextPage && !events.isFetchingNextPage && !events.isFetchNextPageError)
            events.fetchNextPage();
        }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            {scope.isSystemAdmin ? <AdminFamilyPicker /> : null}
            {scope.familyId ? (
              <Button
                title="+ Tạo sự kiện"
                onPress={() =>
                  drawer
                    .getParent<NativeStackNavigationProp<RootStackParamList>>()
                    ?.navigate('EventForm', {})
                }
              />
            ) : null}
            {viewSwitch}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['upcoming', 'past'] as const).map((value) => (
                <Pressable
                  key={value}
                  onPress={() => choosePeriod(value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: period === value }}
                  style={{
                    flex: 1,
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: 6,
                    padding: 12,
                    alignItems: 'center',
                    backgroundColor: period === value ? colors.secondary : colors.surface,
                  }}
                >
                  <Text style={[text.label, { color: colors.textPrimary }]}>
                    {value === 'upcoming' ? 'Sắp tới' : 'Đã qua'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
        renderItem={({ item }) => <EventCard item={item} onOpen={open} />}
        ListEmptyComponent={
          events.isPending ? (
            <Loading />
          ) : events.isError ? (
            <ErrorPanel error={events.error} retry={() => events.refetch()} />
          ) : (
            <EmptyPanel
              message={
                period === 'upcoming' ? 'Chưa có sự kiện sắp tới.' : 'Chưa có sự kiện đã qua.'
              }
            />
          )
        }
        ListFooterComponent={
          events.isFetchNextPageError ? (
            <ErrorPanel error={events.error} retry={() => events.fetchNextPage()} />
          ) : (
            <ListLoadingMore loading={events.isFetchingNextPage} />
          )
        }
      />
    </View>
  );
}
