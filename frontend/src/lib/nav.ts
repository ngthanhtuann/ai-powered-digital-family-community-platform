export type Role = 'MEMBER' | 'BRANCH_ADMIN' | 'SYSTEM_ADMIN';
export type AppRole = Role | 'UNVERIFIED';

export interface NavItem {
  label: string;
  /** Tên đầy đủ trên header khi nhãn menu đã rút gọn cho vừa một dòng (design-system.md mục 5.2). */
  title?: string;
  href?: string;
  roles?: Role[];
  icon: string;
  /** Hiện số việc đang chờ cạnh mục menu (chỉ trưởng họ, trưởng chi). */
  pendingCount?: 'joinRequests' | 'contentReports';
}

export interface NavSection {
  heading?: string;
  /** Nhóm thu/mở được để menu dài vừa một màn. */
  collapsible?: boolean;
  items: NavItem[];
  roles?: Role[];
}

export const ACCOUNT_HEADING = 'Tài khoản';
const ADMIN_ROLES: Role[] = ['BRANCH_ADMIN', 'SYSTEM_ADMIN'];
const ALL_ROLES: Role[] = ['MEMBER', 'BRANCH_ADMIN', 'SYSTEM_ADMIN'];

export const NAV_SECTIONS: NavSection[] = [
  {
    items: [
      { label: 'Tổng quan', href: '/', icon: 'layout-dashboard', roles: ALL_ROLES },
      { label: 'Trợ lý AI', href: '/assistant', icon: 'sparkles', roles: ALL_ROLES },
    ],
  },
  {
    heading: 'Gia phả',
    items: [
      { label: 'Thành viên', href: '/members', icon: 'users', roles: ALL_ROLES },
      { label: 'Cây gia phả', href: '/tree', icon: 'network', roles: ALL_ROLES },
      { label: 'Tra cứu xưng hô', href: '/relationship', icon: 'search', roles: ALL_ROLES },
    ],
  },
  {
    heading: 'Cộng đồng',
    items: [
      { label: 'Bảng tin', href: '/community', icon: 'message-square', roles: ALL_ROLES },
      { label: 'Sự kiện & Giỗ chạp', href: '/events', icon: 'calendar-days', roles: ALL_ROLES },
      { label: 'Danh bạ', href: '/directory', icon: 'contact-round', roles: ALL_ROLES },
    ],
  },
  {
    heading: 'Di sản',
    items: [
      { label: 'Lịch sử dòng họ', href: '/heritage', icon: 'book-open', roles: ALL_ROLES },
      { label: 'Thư viện ảnh', href: '/heritage/photos', icon: 'image', roles: ALL_ROLES },
      { label: 'Kho lưu trữ số', href: '/heritage/documents', icon: 'archive', roles: ALL_ROLES },
    ],
  },
  {
    heading: 'Quản lý',
    collapsible: true,
    roles: ADMIN_ROLES,
    items: [
      {
        label: 'Duyệt tham gia',
        title: 'Duyệt yêu cầu tham gia',
        href: '/join-requests',
        icon: 'user-check',
        roles: ADMIN_ROLES,
        pendingCount: 'joinRequests',
      },
      {
        label: 'Trưởng chi',
        title: 'Phân công trưởng chi',
        href: '/family-roles',
        icon: 'user-cog',
        roles: ADMIN_ROLES,
      },
      { label: 'Kiểm duyệt', title: 'Kiểm duyệt nội dung', href: '/kiem-duyet', icon: 'shield-check', roles: ['BRANCH_ADMIN'], pendingCount: 'contentReports' },
      { label: 'Thống kê', href: '/dashboard', icon: 'chart-column', roles: ADMIN_ROLES },
      { label: 'Báo cáo', href: '/reports', icon: 'chart-column', roles: ADMIN_ROLES },
    ],
  },
  {
    heading: 'Quản trị hệ thống',
    collapsible: true,
    roles: ['SYSTEM_ADMIN'],
    items: [
      { label: 'Quản lý người dùng', href: '/admin/nguoi-dung', icon: 'user-cog', roles: ['SYSTEM_ADMIN'] },
      { label: 'Kiểm duyệt', title: 'Kiểm duyệt nội dung', href: '/admin/kiem-duyet', icon: 'shield-check', roles: ['SYSTEM_ADMIN'] },
      { label: 'Nhật ký kiểm toán', href: '/admin/nhat-ky', icon: 'history', roles: ['SYSTEM_ADMIN'] },
      { label: 'Sao lưu và khôi phục', href: '/admin/sao-luu', icon: 'database', roles: ['SYSTEM_ADMIN'] },
      { label: 'Cấu hình hệ thống', href: '/admin/cau-hinh', icon: 'sliders-horizontal', roles: ['SYSTEM_ADMIN'] },
    ],
  },
  // Không hiện trên sidebar: AppShell đưa nhóm này vào menu xổ xuống ở tên người dùng góc phải header.
  {
    heading: ACCOUNT_HEADING,
    items: [
      { label: 'Hồ sơ cá nhân', href: '/profile', icon: 'user-round' },
      { label: 'Đổi mật khẩu', href: '/profile/password', icon: 'lock-keyhole' },
    ],
  },
];

export const FAMILY_NAV_ITEM: NavItem = {
  label: 'Gia đình',
  icon: 'house',
};

export function filterNavByRole(items: NavItem[], role: AppRole): NavItem[] {
  if (role === 'UNVERIFIED') return [];
  return items.filter((item) => !item.roles || item.roles.includes(role));
}

export function filterSectionsByRole(sections: NavSection[], role: AppRole): NavSection[] {
  if (role === 'UNVERIFIED') {
    return sections.filter((section) => section.heading === ACCOUNT_HEADING);
  }
  return sections
    .filter((section) => !section.roles || section.roles.includes(role))
    .map((section) => ({ ...section, items: filterNavByRole(section.items, role) }))
    .filter((section) => section.items.length > 0);
}
