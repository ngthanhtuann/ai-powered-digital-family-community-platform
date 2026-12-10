'use client';

import {
  Archive,
  BookOpen,
  CalendarDays,
  ChartColumn,
  ChevronDown,
  ContactRound,
  Database,
  GitFork,
  History,
  House,
  Image,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  UserCog,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getMyMembership, getMyProfile, logout } from '@/services/auth';
import { memberRoleLabel } from '@/services/admin';
import { SemanticSearchBox } from '@/components/layout/SemanticSearchBox';
import { AdminFamilyPicker } from '@/components/admin/AdminFamilyPicker';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { Button } from '@/components/ui/Button';
import { ActionMenu } from '@/components/ui/ActionMenu';
import { tokenStorage } from '@/lib/token-storage';
import { joinRequestsApi } from '@/services/join-requests';
import { moderationApi } from '@/services/community/posts';
import {
  ACCOUNT_HEADING,
  FAMILY_NAV_ITEM,
  NAV_SECTIONS,
  filterSectionsByRole,
  type AppRole,
  type NavItem,
} from '@/lib/nav';

const ICONS: Record<string, LucideIcon> = {
  archive: Archive,
  'book-open': BookOpen,
  'calendar-days': CalendarDays,
  'chart-column': ChartColumn,
  'contact-round': ContactRound,
  database: Database,
  network: GitFork,
  history: History,
  house: House,
  image: Image,
  'layout-dashboard': LayoutDashboard,
  'lock-keyhole': LockKeyhole,
  'log-out': LogOut,
  'message-square': MessageSquare,
  search: Search,
  'shield-check': ShieldCheck,
  'sliders-horizontal': SlidersHorizontal,
  sparkles: Sparkles,
  'user-check': UserCheck,
  'user-cog': UserCog,
  'user-round': UserRound,
  users: Users,
};

function isPublicRoute(pathname: string) {
  return pathname === '/login' || pathname === '/register' || pathname === '/forgot-password';
}

// Trang không có trong menu nhưng thuộc một mục: cây của gia đình mở từ mục "Cây gia phả" (/tree chuyển hướng tới).
const ROUTE_ALIASES: [RegExp, string][] = [[/^\/families\/[^/]+\/tree$/, '/tree']];
// Tiêu đề header cho trang không thuộc mục menu nào.
const EXTRA_TITLES: [RegExp, string][] = [
  [/^\/persons\//, 'Trang cá nhân'],
  [/^\/profile\/account$/, 'Tài khoản đăng nhập'],
  [/^\/search$/, 'Tìm kiếm'],
  [/^\/heritage\/outstanding-members/, 'Người tiêu biểu'],
  [/^\/heritage\/stories\//, 'Câu chuyện gia đình'],
];

// Trang hướng dẫn UI kit dành cho lập trình viên: không hiện cho người dùng ở bản build chạy thật.
const SHOW_UI_KIT = process.env.NODE_ENV !== 'production';

function matchesRoute(path: string, href: string) {
  return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
}

/** Mục menu khớp dài nhất: ở /heritage/photos chỉ sáng "Thư viện ảnh", không sáng thêm "Lịch sử dòng họ". */
function activeHref(pathname: string) {
  const path = ROUTE_ALIASES.find(([pattern]) => pattern.test(pathname))?.[1] ?? pathname;
  return NAV_SECTIONS.flatMap((section) => section.items)
    .map((item) => item.href)
    .filter((href): href is string => Boolean(href) && matchesRoute(path, href as string))
    .sort((a, b) => b.length - a.length)[0];
}

function isCurrentRoute(pathname: string, href?: string) {
  return Boolean(href) && href === activeHref(pathname);
}

/** Số yêu cầu tham gia và báo cáo nội dung đang chờ, để trưởng họ, trưởng chi thấy ngay trên menu. */
function usePendingCounts(role: AppRole) {
  const enabled = role === 'BRANCH_ADMIN';
  // Khóa bắt đầu bằng khóa của trang duyệt để duyệt xong thì số tự cập nhật.
  const join = useQuery({
    queryKey: ['join-requests', 'nav-count'], enabled, staleTime: 60_000,
    queryFn: () => joinRequestsApi.list({ status: 'PENDING', page: 0 }),
  });
  const reports = useQuery({
    queryKey: ['family-reports', 'nav-count'], enabled, staleTime: 60_000,
    queryFn: () => moderationApi.reports({ status: 'PENDING', page: 0 }),
  });
  return { joinRequests: join.data?.meta.total ?? 0, contentReports: reports.data?.meta.total ?? 0 };
}

function MenuEntry({
  item,
  pathname,
  onNavigate,
  count = 0,
}: {
  item: NavItem;
  pathname: string;
  onNavigate?: () => void;
  count?: number;
}) {
  const Icon = ICONS[item.icon];
  const className = [
    'flex min-h-11 items-center gap-3 rounded-control px-3 py-2 text-body transition-colors',
    isCurrentRoute(pathname, item.href)
      ? 'bg-secondary font-semibold text-text-primary'
      : item.href
        ? 'text-cream-on-dark hover:bg-gold-hover hover:text-text-primary'
        : 'cursor-not-allowed text-cream-on-dark/60',
  ].join(' ');
  const icon = Icon ? <Icon aria-hidden="true" size={20} strokeWidth={1.5} /> : null;
  const content = (
    <>
      {icon}
      <span className="min-w-0 flex-1">{item.label}</span>
      {count > 0 && (
        <span className="shrink-0 rounded-full bg-surface px-2 text-caption font-semibold text-text-primary">
          {count > 99 ? '99+' : count}<span className="sr-only"> đang chờ</span>
        </span>
      )}
      {!item.href && <span className="sr-only">(sắp ra mắt)</span>}
    </>
  );

  return item.href ? (
    <Link
      href={item.href}
      aria-current={isCurrentRoute(pathname, item.href) ? 'page' : undefined}
      className={className}
      onClick={onNavigate}
    >
      {content}
    </Link>
  ) : (
    <span aria-disabled="true" title="Sắp ra mắt" className={className}>
      {content}
    </span>
  );
}

function Navigation({
  role,
  pathname,
  isPending,
  onNavigate,
  id,
}: {
  role: AppRole;
  pathname: string;
  isPending: boolean;
  onNavigate?: () => void;
  id?: string;
}) {
  const sections = filterSectionsByRole(NAV_SECTIONS, role).filter((section) => section.heading !== ACCOUNT_HEADING);
  const pending = usePendingCounts(role);
  const familyPath = isPending ? '/pending-approval' : '/join-family';

  return (
    <nav id={id} aria-label="Điều hướng chính" className="flex flex-1 flex-col gap-4">
      {role === 'UNVERIFIED' && (
        <div>
          <MenuEntry
            item={{ ...FAMILY_NAV_ITEM, href: familyPath }}
            pathname={pathname}
            onNavigate={onNavigate}
          />
        </div>
      )}
      {sections.map((section, index) => {
        const list = (
          <ul className="flex flex-col gap-1">
            {section.items.map((item) => (
              <li key={item.label}>
                <MenuEntry item={item} pathname={pathname} onNavigate={onNavigate}
                  count={item.pendingCount ? pending[item.pendingCount] : 0} />
              </li>
            ))}
          </ul>
        );
        const headingClass = 'px-3 text-caption font-semibold uppercase tracking-wide text-cream-on-dark/70';
        return section.collapsible ? (
          <details key={section.heading} open className="group">
            <summary className="mb-1 flex min-h-11 cursor-pointer list-none items-center justify-between rounded-control pr-3 hover:bg-cream-on-dark/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info [&::-webkit-details-marker]:hidden">
              <h2 className={headingClass}>{section.heading}</h2>
              <ChevronDown aria-hidden="true" size={16} strokeWidth={1.5}
                className="text-cream-on-dark/70 transition-transform group-open:rotate-180" />
            </summary>
            {list}
          </details>
        ) : (
          <section key={section.heading ?? `top-${index}`}>
            {section.heading && <h2 className={`mb-1 ${headingClass}`}>{section.heading}</h2>}
            {list}
          </section>
        );
      })}
    </nav>
  );
}

/** Menu ở màn dưới 1024px: ngăn kéo trượt từ trái, dùng <dialog> gốc như Modal để có sẵn khóa focus và Escape. */
function MobileDrawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  useEffect(() => {
    // Phóng cửa sổ lên cỡ có sidebar thì đóng, để ngăn kéo đã ẩn không còn khóa trang.
    const wide = window.matchMedia('(min-width: 1024px)');
    const onChange = () => { if (wide.matches) onClose(); };
    wide.addEventListener('change', onChange);
    return () => wide.removeEventListener('change', onChange);
  }, [onClose]);
  return (
    // Bấm nền tối để đóng; Escape đóng qua sự kiện cancel gốc của <dialog>.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialogRef}
      id="mobile-navigation"
      aria-label="Menu"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-0 h-dvh max-h-none w-sidebar max-w-[85vw] bg-primary p-0 backdrop:bg-primary/45 lg:hidden"
    >
      <div className="flex min-h-full flex-col gap-6 px-3 py-5">{children}</div>
    </dialog>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useRef(() => setMenuOpen(false)).current;
  const [hasSession, setHasSession] = useState(false);
  const publicRoute = isPublicRoute(pathname);
  useEffect(() => {
    setHasSession(Boolean(tokenStorage.getAccess()));
  }, [pathname]);

  const profile = useQuery({
    queryKey: ['app-shell-profile'],
    queryFn: getMyProfile,
    enabled: hasSession && !publicRoute,
  });
  const membership = useQuery({
    queryKey: ['app-shell-membership'],
    queryFn: getMyMembership,
    enabled: hasSession && !publicRoute,
  });

  if (publicRoute) return children;

  const isSystemAdmin = profile.data?.roles.includes('SYSTEM_ADMIN') ?? false;
  const isPending = membership.data?.status === 'PENDING';
  const role: AppRole = isSystemAdmin
    ? 'SYSTEM_ADMIN'
    : membership.data?.status === 'APPROVED'
      ? membership.data.role === 'BRANCH_ADMIN'
        ? 'BRANCH_ADMIN'
        : 'MEMBER'
      : 'UNVERIFIED';
  const currentItem = NAV_SECTIONS.flatMap((section) => section.items).find((item) =>
    isCurrentRoute(pathname, item.href),
  );
  const pageTitle =
    role === 'UNVERIFIED'
      ? 'Gia đình'
      : pathname === '/ui-kit'
        ? 'Hướng dẫn UI kit'
        : (EXTRA_TITLES.find(([pattern]) => pattern.test(pathname))?.[1] ?? currentItem?.title ?? currentItem?.label ?? 'Tổng quan');
  const familyName = membership.data?.familyName ?? '';
  const accessError = profile.error ?? membership.error;
  const accountItems = [
    ...(NAV_SECTIONS.find((section) => section.heading === ACCOUNT_HEADING)?.items ?? []).map((item) => ({
      label: item.label,
      onSelect: () => router.push(item.href ?? '/'),
    })),
    { label: 'Đăng xuất', separated: true, onSelect: () => void logout() },
  ];
  const fullName = profile.data?.fullName ?? '';

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-sidebar shrink-0 flex-col gap-6 overflow-y-auto bg-primary px-3 py-5 [scrollbar-color:theme(colors.border-strong)_transparent] [scrollbar-width:thin] lg:flex">
        <Link
          href="/"
          className="rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info"
        >
          <span className="block text-section-title text-cream-on-dark">FamilyConnect</span>
          <span className="mt-1 block truncate text-caption text-cream-on-dark/80">
            {familyName || 'Cộng đồng gia đình'}
          </span>
        </Link>
        <Navigation role={role} pathname={pathname} isPending={isPending} id="desktop-navigation" />
        {SHOW_UI_KIT && (
          <Link href="/ui-kit" className="text-center text-caption text-cream-on-dark underline">
            Hướng dẫn UI kit
          </Link>
        )}
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <div className="flex h-16 items-center justify-between bg-primary px-4 text-cream-on-dark lg:hidden">
          <Link href="/" className="min-w-0">
            <span className="block truncate text-section-title">FamilyConnect</span>
            <span className="block truncate text-caption text-cream-on-dark/80">
              {familyName || 'Cộng đồng gia đình'}
            </span>
          </Link>
          <button
            type="button"
            aria-controls="mobile-navigation"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control px-3 text-label text-cream-on-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info"
          >
            <Menu aria-hidden="true" size={20} strokeWidth={1.5} />
            Menu
          </button>
        </div>

        <header className="flex min-h-header items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3 md:px-6 lg:px-8 lg:py-0">
          {/* Tiêu đề header không phải h1: mỗi trang tự có đúng một h1. Trên điện thoại ẩn để không lặp tiêu đề trang
              và thanh thương hiệu ở trên đã có tên gia đình. */}
          <div className="hidden lg:block">
            <p className="text-section-title">{pageTitle}</p>
            <p className="mt-1 text-body text-text-secondary">
              {familyName ||
                (role === 'UNVERIFIED'
                  ? 'Tham gia hoặc chờ duyệt vào gia đình'
                  : 'Không gian kết nối gia đình')}
            </p>
          </div>
          {role !== 'UNVERIFIED' && (
            <div className="min-w-0 flex-1 lg:px-8">
              <SemanticSearchBox systemAdmin={role === 'SYSTEM_ADMIN'} />
            </div>
          )}
          <div className="flex items-center gap-3 text-right">
            {role === 'SYSTEM_ADMIN' && <AdminFamilyPicker />}
            {role !== 'UNVERIFIED' && <NotificationBell />}
            {/* Bấm tên mở menu tài khoản (Hồ sơ, Đổi mật khẩu, Đăng xuất). Tên và vai trò xếp hai dòng,
                không xuống dòng giữa chữ, để nhãn "Trưởng họ" không bị cắt; điện thoại chỉ hiện chữ cái đầu. */}
            {profile.data && (
              <ActionMenu
                label={`Tài khoản ${fullName}`}
                items={accountItems}
                buttonClassName="flex min-h-11 items-center gap-2 rounded-control px-2 text-text-primary hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info"
                icon={
                  <>
                    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-label text-cream-on-dark">
                      {fullName.trim().split(/\s+/).pop()?.charAt(0).toUpperCase()}
                    </span>
                    <span className="hidden shrink-0 text-right md:block">
                      <span className="block whitespace-nowrap text-label">{fullName}</span>
                      {role !== 'UNVERIFIED' && membership.data && (
                        <span className="block whitespace-nowrap text-caption text-text-secondary">
                          {role === 'SYSTEM_ADMIN' ? 'Quản trị hệ thống'
                            : memberRoleLabel(membership.data.role, membership.data.branchId, membership.data.branchName)}
                        </span>
                      )}
                    </span>
                    <ChevronDown aria-hidden="true" size={16} strokeWidth={1.5} />
                  </>
                }
              />
            )}
            {profile.isLoading && (
              <p className="hidden text-caption text-text-secondary md:block">Đang tải tài khoản...</p>
            )}
          </div>
        </header>

        <main className="w-full flex-1 px-4 py-5 md:px-6 md:py-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1440px]">
            {accessError && (
              // Query mặc định không tự thử lại (providers.tsx), nên cần nút để menu theo vai trò hiện lại mà không phải F5.
              <div
                role="alert"
                className="mb-4 space-y-2 rounded-card border border-error bg-error-soft p-4 text-body text-error"
              >
                <p className="break-words">Không tải được thông tin tài khoản: {(accessError as Error).message}</p>
                <Button
                  variant="secondary"
                  fullWidth={false}
                  loading={profile.isFetching || membership.isFetching}
                  onClick={() => {
                    void profile.refetch();
                    void membership.refetch();
                  }}
                >
                  Thử lại
                </Button>
              </div>
            )}
            {children}
          </div>
        </main>

        <MobileDrawer open={menuOpen} onClose={closeMenu}>
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <span className="block text-section-title text-cream-on-dark">FamilyConnect</span>
              <span className="mt-1 block truncate text-caption text-cream-on-dark/80">
                {familyName || 'Cộng đồng gia đình'}
              </span>
            </span>
            <button
              type="button"
              aria-label="Đóng menu"
              onClick={closeMenu}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-cream-on-dark hover:bg-gold-hover hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info"
            >
              <X aria-hidden="true" size={20} strokeWidth={1.5} />
            </button>
          </div>
          <Navigation role={role} pathname={pathname} isPending={isPending} onNavigate={closeMenu} />
          {SHOW_UI_KIT && (
            <Link href="/ui-kit" onClick={closeMenu} className="text-caption text-cream-on-dark underline">
              Hướng dẫn UI kit
            </Link>
          )}
        </MobileDrawer>
      </div>
    </div>
  );
}
