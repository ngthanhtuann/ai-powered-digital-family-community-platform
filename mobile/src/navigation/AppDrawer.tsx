// Menu drawer trong ứng dụng (mobile.md mục 3.1; không dùng tab bar), cùng danh sách theo vai trò với web (design-system.md 5.2).
// Các module khác (Bảng tin, Sự kiện, Gia phả, AI...) thêm màn vào đây và vào AppDrawerParamList.
import {
  createDrawerNavigator,
  DrawerContentScrollView,
  DrawerItem,
  type DrawerContentComponentProps,
  type DrawerNavigationProp,
} from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import { useState, type ComponentType } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChangePasswordScreen } from '../screens/ChangePasswordScreen';
import { DirectoryScreen } from '../screens/DirectoryScreen';
import { EventsScreen } from '../screens/EventsScreen';
import { HeritageScreen } from '../screens/HeritageScreen';
import { FamilyTreeScreen } from '../screens/FamilyTreeScreen';
import { FeedScreen } from '../screens/FeedScreen';
import { RelationshipScreen } from '../screens/RelationshipScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { notificationsApi } from '../services/notifications';
import { AiChatScreen } from '../screens/AiChatScreen';
import { AiSearchScreen } from '../screens/AiSearchScreen';
import { AiSourceDetailScreen } from '../screens/AiSourceDetailScreen';
import { useSession } from '../session/SessionContext';
import { useFamilyScope } from '../session/FamilyScope';
import { FamilyRolesScreen, JoinRequestsScreen, MembersScreen } from '../screens/ManageScreens';
import { AnnouncementsScreen, OutstandingMembersScreen } from '../screens/ContentManageScreens';
import { DashboardScreen, ReportsScreen } from '../screens/DashboardScreens';
import {
  AdminAuditScreen,
  AdminBackupScreen,
  AdminConfigScreen,
  AdminModerationScreen,
  AdminUsersScreen,
  FamilyModerationScreen,
} from '../screens/AdminScreens';
import { joinRequestsApi } from '../services/admin';
import { moderationApi } from '../services/community';
import { colors, text } from '../theme';
import type { AppDrawerParamList, RootStackParamList } from './types';

const Drawer = createDrawerNavigator<AppDrawerParamList>();

function NotificationBell({ onPress }: { onPress: () => void }) {
  const { data: unread = 0 } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: notificationsApi.unreadCount,
    refetchInterval: 30000,
  });
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Thông báo, ${unread} chưa đọc`}
      style={{
        paddingHorizontal: 16,
        paddingVertical: 8,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Text style={{ fontSize: 22 }}>🔔</Text>
      {unread > 0 ? (
        <View
          style={{
            backgroundColor: colors.error,
            borderRadius: 12,
            minWidth: 18,
            height: 18,
            alignItems: 'center',
            justifyContent: 'center',
            marginLeft: -6,
            marginTop: -15,
            paddingHorizontal: 3,
          }}
        >
          <Text style={{ color: colors.surface, fontSize: 10, fontWeight: '700' }}>
            {unread > 99 ? '99+' : unread}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function withAssistantFab<P extends object>(Screen: ComponentType<P>) {
  return function ScreenWithAssistantFab(props: P) {
    const navigation = useNavigation<DrawerNavigationProp<AppDrawerParamList>>();
    return (
      <View style={{ flex: 1 }}>
        <Screen {...props} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Trợ lý AI"
          onPress={() => navigation.navigate('AiChat')}
          style={{
            position: 'absolute',
            right: 16,
            bottom: 20,
            minHeight: 48,
            borderRadius: 24,
            paddingHorizontal: 18,
            justifyContent: 'center',
            backgroundColor: colors.primary,
            borderWidth: 1,
            borderColor: colors.secondary,
            elevation: 5,
          }}
        >
          <Text style={[text.label, { color: colors.creamOnDark }]}>Trợ lý AI</Text>
        </Pressable>
      </View>
    );
  };
}

const HomeWithFab = withAssistantFab(HomeScreen);
const AiSearchWithFab = withAssistantFab(AiSearchScreen);
const AiSourceDetailWithFab = withAssistantFab(AiSourceDetailScreen);
const ProfileWithFab = withAssistantFab(ProfileScreen);
const ChangePasswordWithFab = withAssistantFab(ChangePasswordScreen);
const RelationshipWithFab = withAssistantFab(RelationshipScreen);

type RouteName = keyof AppDrawerParamList;

/** Nhóm menu theo nav.ts của web (design-system.md mục 5.2); Quản lý, Quản trị hệ thống thu/mở được. */
const SECTIONS: { heading?: string; collapsible?: boolean; routes: RouteName[] }[] = [
  { routes: ['Home', 'AiChat', 'AiSearch'] },
  { heading: 'Gia phả', routes: ['Members', 'FamilyTree', 'Relationship'] },
  { heading: 'Cộng đồng', routes: ['Feed', 'Events', 'Announcements', 'Directory'] },
  { heading: 'Di sản', routes: ['Heritage', 'OutstandingMembers'] },
  {
    heading: 'Quản lý',
    collapsible: true,
    routes: ['JoinRequests', 'FamilyRoles', 'FamilyModeration', 'Dashboard', 'Reports'],
  },
  {
    heading: 'Quản trị hệ thống',
    collapsible: true,
    routes: ['AdminUsers', 'AdminModeration', 'AdminAudit', 'AdminBackup', 'AdminConfig'],
  },
  { heading: 'Tài khoản', routes: ['Profile', 'ChangePassword'] },
];

/** Số yêu cầu tham gia và báo cáo đang chờ cho trưởng họ, trưởng chi (như usePendingCounts của web). */
function usePendingCounts(enabled: boolean): Partial<Record<RouteName, number>> {
  // Khóa bắt đầu bằng khóa của màn duyệt để duyệt xong thì số tự cập nhật.
  const join = useQuery({
    queryKey: ['join-requests', 'nav-count'],
    enabled,
    staleTime: 60_000,
    queryFn: () => joinRequestsApi.list({ status: 'PENDING', page: 0 }),
  });
  const reports = useQuery({
    queryKey: ['family-reports', 'nav-count'],
    enabled,
    staleTime: 60_000,
    queryFn: () => moderationApi.reports({ status: 'PENDING', page: 0 }),
  });
  return {
    JoinRequests: join.data?.meta.total ?? 0,
    FamilyModeration: reports.data?.meta.total ?? 0,
  };
}

function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <View
      style={{
        backgroundColor: colors.error,
        borderRadius: 10,
        minWidth: 20,
        height: 20,
        paddingHorizontal: 5,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: colors.surface, fontSize: 11, fontWeight: '700' }}>
        {count > 99 ? '99+' : count}
      </Text>
    </View>
  );
}

function DrawerContent({ state, descriptors, navigation }: DrawerContentComponentProps) {
  const { session, signOut } = useSession();
  const scope = useFamilyScope();
  const familyName = session.status === 'signedIn' ? session.membership.familyName : null;
  const pending = usePendingCounts(scope.isAdmin && !scope.isSystemAdmin);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const indexOf = new Map(state.routes.map((r, i) => [r.name as RouteName, i]));
  return (
    <DrawerContentScrollView style={{ backgroundColor: colors.primary }}>
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 2 }}>
        <Text style={[text.sectionTitle, { color: colors.creamOnDark }]}>FamilyConnect</Text>
        {familyName ? (
          <Text style={[text.caption, { color: colors.creamOnDark }]}>{familyName}</Text>
        ) : null}
      </View>
      {SECTIONS.map((section, sectionIndex) => {
        const routes = section.routes.filter((name) => indexOf.has(name));
        if (routes.length === 0) return null;
        const key = section.heading ?? `top-${sectionIndex}`;
        const open = !closed[key];
        const heading = section.heading ? (
          <Text
            style={[
              text.caption,
              { color: colors.creamOnDark, opacity: 0.7, fontWeight: '600', letterSpacing: 0.5 },
            ]}
          >
            {section.heading.toUpperCase()}
          </Text>
        ) : null;
        return (
          <View key={key} style={{ marginTop: section.heading ? 12 : 0 }}>
            {section.collapsible ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={`${section.heading}, ${open ? 'thu gọn' : 'mở rộng'}`}
                onPress={() => setClosed((c) => ({ ...c, [key]: open }))}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 18,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                {heading}
                <Text style={{ color: colors.creamOnDark, opacity: 0.7 }}>{open ? '▴' : '▾'}</Text>
              </Pressable>
            ) : heading ? (
              <View style={{ paddingHorizontal: 18, paddingBottom: 4 }}>{heading}</View>
            ) : null}
            {open
              ? routes.map((name) => {
                  const index = indexOf.get(name)!;
                  const route = state.routes[index];
                  const { options } = descriptors[route.key];
                  const label =
                    typeof options.drawerLabel === 'string'
                      ? options.drawerLabel
                      : (options.title ?? route.name);
                  const focused = state.index === index;
                  return (
                    <DrawerItem
                      key={route.key}
                      label={({ color }) => (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={[text.label, { color, flexShrink: 1 }]} numberOfLines={1}>
                            {label}
                          </Text>
                          <CountBadge count={pending[name] ?? 0} />
                        </View>
                      )}
                      accessibilityLabel={
                        pending[name] ? `${label}, ${pending[name]} việc đang chờ` : label
                      }
                      focused={focused}
                      activeBackgroundColor={colors.secondary}
                      activeTintColor={colors.textPrimary}
                      inactiveTintColor={colors.creamOnDark}
                      onPress={() => navigation.navigate(route.name)}
                    />
                  );
                })
              : null}
          </View>
        );
      })}
      <DrawerItem
        label="Đăng xuất"
        labelStyle={{ color: colors.creamOnDark }}
        onPress={() => signOut()}
      />
    </DrawerContentScrollView>
  );
}

export function AppDrawer() {
  const scope = useFamilyScope();
  return (
    <Drawer.Navigator
      drawerContent={(props) => <DrawerContent {...props} />}
      screenOptions={({ navigation }) => ({
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.textPrimary,
        headerRight: () => (
          <NotificationBell
            onPress={() =>
              navigation
                .getParent<NativeStackNavigationProp<RootStackParamList>>()
                ?.navigate('Notifications')
            }
          />
        ),
        sceneStyle: { backgroundColor: colors.background },
        drawerActiveBackgroundColor: colors.secondary,
        drawerActiveTintColor: colors.textPrimary,
        drawerInactiveTintColor: colors.creamOnDark,
      })}
    >
      <Drawer.Screen name="Home" component={HomeWithFab} options={{ title: 'Tổng quan' }} />
      {/* Bảng tin, Sự kiện là danh sách cuộn: không gắn nút nổi Trợ lý AI để khỏi che bài cuối; mở AI từ menu. */}
      <Drawer.Screen name="Feed" component={FeedScreen} options={{ title: 'Bảng tin' }} />
      <Drawer.Screen
        name="Events"
        component={EventsScreen}
        options={{ title: 'Sự kiện & Giỗ chạp' }}
      />
      <Drawer.Screen
        name="Announcements"
        component={AnnouncementsScreen}
        options={{ title: 'Thông báo gia đình' }}
      />
      <Drawer.Screen name="Members" component={MembersScreen} options={{ title: 'Thành viên' }} />
      {/* Gia phả (SCRUM-90): cây là danh sách cuộn nên không gắn nút nổi AI, giống Bảng tin. */}
      <Drawer.Screen
        name="FamilyTree"
        component={FamilyTreeScreen}
        options={{ title: 'Cây gia phả' }}
      />
      <Drawer.Screen
        name="Relationship"
        component={RelationshipWithFab}
        options={{ title: 'Tra cứu xưng hô' }}
      />
      {/* Danh bạ, Di sản (SCRUM-92) là danh sách cuộn nên không gắn nút nổi AI. */}
      <Drawer.Screen name="Directory" component={DirectoryScreen} options={{ title: 'Danh bạ' }} />
      <Drawer.Screen name="Heritage" component={HeritageScreen} options={{ title: 'Di sản' }} />
      <Drawer.Screen
        name="OutstandingMembers"
        component={OutstandingMembersScreen}
        options={{ title: 'Người tiêu biểu' }}
      />
      <Drawer.Screen name="AiChat" component={AiChatScreen} options={{ title: 'Trợ lý AI' }} />
      <Drawer.Screen name="AiSearch" component={AiSearchWithFab} options={{ title: 'Tìm kiếm' }} />
      <Drawer.Screen
        name="AiSourceDetail"
        component={AiSourceDetailWithFab}
        options={{ title: 'Chi tiết', drawerItemStyle: { display: 'none' } }}
      />
      {/* Nhóm Quản lý: trưởng chi, trưởng họ, quản trị (như web). */}
      {scope.isAdmin ? (
        <>
          <Drawer.Screen
            name="JoinRequests"
            component={JoinRequestsScreen}
            options={{ title: 'Duyệt yêu cầu tham gia', drawerLabel: 'Duyệt tham gia' }}
          />
          <Drawer.Screen
            name="Dashboard"
            component={DashboardScreen}
            options={{ title: 'Thống kê' }}
          />
          <Drawer.Screen name="Reports" component={ReportsScreen} options={{ title: 'Báo cáo' }} />
        </>
      ) : null}
      {scope.isFamilyHead ? (
        <Drawer.Screen
          name="FamilyRoles"
          component={FamilyRolesScreen}
          options={{ title: 'Phân công trưởng chi', drawerLabel: 'Trưởng chi' }}
        />
      ) : null}
      {/* Trưởng họ, trưởng chi kiểm duyệt nội dung trong phạm vi mình; quản trị hệ thống dùng mục ở nhóm Quản trị. */}
      {scope.isAdmin && !scope.isSystemAdmin ? (
        <Drawer.Screen
          name="FamilyModeration"
          component={FamilyModerationScreen}
          options={{ title: 'Kiểm duyệt nội dung', drawerLabel: 'Kiểm duyệt' }}
        />
      ) : null}
      {/* Nhóm Quản trị hệ thống: chỉ SYSTEM_ADMIN. */}
      {scope.isSystemAdmin ? (
        <>
          <Drawer.Screen
            name="AdminUsers"
            component={AdminUsersScreen}
            options={{ title: 'Quản lý người dùng' }}
          />
          <Drawer.Screen
            name="AdminModeration"
            component={AdminModerationScreen}
            options={{ title: 'Kiểm duyệt nội dung', drawerLabel: 'Kiểm duyệt' }}
          />
          <Drawer.Screen
            name="AdminAudit"
            component={AdminAuditScreen}
            options={{ title: 'Nhật ký kiểm toán' }}
          />
          <Drawer.Screen
            name="AdminBackup"
            component={AdminBackupScreen}
            options={{ title: 'Sao lưu và khôi phục' }}
          />
          <Drawer.Screen
            name="AdminConfig"
            component={AdminConfigScreen}
            options={{ title: 'Cấu hình hệ thống' }}
          />
        </>
      ) : null}
      <Drawer.Screen
        name="Profile"
        component={ProfileWithFab}
        options={{ title: 'Hồ sơ cá nhân' }}
      />
      <Drawer.Screen
        name="ChangePassword"
        component={ChangePasswordWithFab}
        options={{ title: 'Đổi mật khẩu' }}
      />
    </Drawer.Navigator>
  );
}
