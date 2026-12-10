'use client';

import { useMemo, useState } from 'react';
import { Calendar, Layers, MessageSquare, Users, type LucideIcon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { datedFileName, saveBlob } from '@/lib/download';
import { getMyMembership, getMyProfile } from '@/services/auth';
import { dashboardApi, getManagedBranches, type DashboardStatistics } from '@/services/dashboard';
import tailwindConfig from '../../../tailwind.config';

// Recharts cần mã màu dạng chuỗi nên đọc thẳng token trong tailwind.config (design-system.md mục 6).
const tokens = tailwindConfig.theme?.extend?.colors as Record<string, string>;
const chartColors = [
  tokens.primary,
  tokens.secondary,
  tokens.success,
  tokens.info,
  tokens.warning,
  tokens['text-secondary'],
];
const selectClass =
  'h-[42px] rounded-control border border-border-strong bg-surface px-3 text-body text-text-primary focus-visible:outline-2 focus-visible:outline-info';
const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
/** Thẻ số có biểu tượng ở góc và dòng ghi chú (học từ shadcn-admin features/dashboard/index.tsx). */
function Kpi({ label, icon: Icon, value, note }: { label: string; icon: LucideIcon; value: string; note: string }) {
  return (
    <div className="space-y-2 rounded-card border border-border bg-surface p-4 shadow-card md:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-caption font-medium text-text-secondary">{label}</p>
        <Icon aria-hidden="true" size={18} strokeWidth={1.5} className="shrink-0 text-text-secondary" />
      </div>
      <p className="text-3xl font-semibold text-primary">{value}</p>
      <p className="text-caption text-text-secondary">{note}</p>
    </div>
  );
}

function chartEmpty(data: DashboardStatistics | undefined, values: number[]) {
  return !data || values.every((value) => value === 0);
}

/** Danh sách xếp hạng (học từ DashboardProgressBarCard của Tremor): tên không bị ngắt, thanh tính theo nhóm lớn nhất. */
function RankList({ items }: { items: (readonly [string | null | undefined, number])[] }) {
  const top = items.slice(0, 8);
  const max = Math.max(1, ...top.map(([, count]) => count));
  return (
    <ul className="space-y-3">
      {top.map(([name, count]) => (
        <li key={name ?? ''}>
          <div className="flex justify-between gap-3 text-body">
            <span className="min-w-0 break-words">{name || 'Chưa rõ'}</span>
            <span className="shrink-0 font-semibold">{count}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-background">
            <div className="h-full rounded-full bg-primary" style={{ width: `${(count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Biểu đồ chỉ vẽ 8 mục đầu; "Xem thêm" mở danh sách đầy đủ (góp ý 16/11/2026). */
function FullList({ items, unit }: { items: (readonly [string | null | undefined, number])[]; unit: string }) {
  if (items.length <= 8) return null;
  return (
    <details className="mt-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-label text-info">
        Xem thêm ({items.length} {unit})
      </summary>
      <ul className="mt-2 max-h-72 divide-y divide-border overflow-y-auto">
        {items.map(([name, count]) => (
          <li key={name ?? ''} className="flex justify-between gap-3 py-2 text-body">
            <span className="min-w-0 break-words">{name || 'Chưa rõ'}</span>
            <span className="shrink-0 text-text-secondary">{count} người</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function DashboardPage() {
  const [selectedFamily, setSelectedFamily] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [tab, setTab] = useState<'members' | 'activity'>('members');
  const membership = useQuery({ queryKey: ['app-shell-membership'], queryFn: getMyMembership });
  const profile = useQuery({ queryKey: ['app-shell-profile'], queryFn: getMyProfile });
  const isSystemAdmin = profile.data?.roles.includes('SYSTEM_ADMIN') ?? false;
  const isBranchAdmin =
    membership.data?.status === 'APPROVED' && membership.data.role === 'BRANCH_ADMIN';
  const isDashboardAdmin = isSystemAdmin || isBranchAdmin;
  const families = useQuery({
    queryKey: ['dashboard-families'],
    queryFn: dashboardApi.families,
    enabled: isSystemAdmin,
  });
  const familyId = isSystemAdmin
    ? selectedFamily || families.data?.[0]?.id || ''
    : membership.data?.familyId || '';
  const branches = useQuery({
    queryKey: ['dashboard-branches', familyId],
    queryFn: () => dashboardApi.branches(familyId),
    enabled: isDashboardAdmin && Boolean(familyId),
  });
  const visibleBranches = useMemo(() => {
    const allBranches = branches.data ?? [];
    const managedBranchId = isBranchAdmin ? membership.data?.branchId : null;
    return managedBranchId ? getManagedBranches(allBranches, managedBranchId) : allBranches;
  }, [branches.data, isBranchAdmin, membership.data?.branchId]);
  const branchId =
    isBranchAdmin && membership.data?.branchId
      ? selectedBranch || membership.data.branchId
      : selectedBranch;
  const statistics = useQuery({
    queryKey: ['dashboard-statistics', familyId, branchId],
    queryFn: () =>
      dashboardApi.statistics({
        ...(isSystemAdmin ? { familyId } : {}),
        ...(branchId ? { branchId } : {}),
      }),
    enabled: isDashboardAdmin && Boolean(familyId),
  });

  if (membership.isPending || profile.isPending) {
    return <p className="text-body text-text-secondary">Đang kiểm tra quyền truy cập...</p>;
  }
  if (!isDashboardAdmin) {
    return (
      <p
        role="alert"
        className="rounded-card border border-error bg-error-soft p-4 text-body text-error"
      >
        Chỉ trưởng họ, trưởng chi và quản trị hệ thống mới xem được thống kê.
      </p>
    );
  }

  const data = statistics.data;
  const genderData = data
    ? [
        { name: 'Nam', value: data.genderStats.MALE },
        { name: 'Nữ', value: data.genderStats.FEMALE },
        { name: 'Khác', value: data.genderStats.OTHER },
      ].filter((item) => item.value > 0)
    : [];
  const genderTotal = genderData.reduce((sum, item) => sum + item.value, 0);
  // Tuần gần nhất so với tuần liền trước, từ weeklyPosts (tự sắp theo weekStart cho chắc).
  const weeks = [...(data?.weeklyPosts ?? [])].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const lastWeek = weeks.at(-1)?.postCount ?? 0;
  const weekDiff = weeks.length >= 2 ? lastWeek - (weeks.at(-2)?.postCount ?? 0) : null;
  const generations = data?.generationStats.filter((item) => item.count > 0).length ?? 0;
  const errors = [families.error, branches.error, statistics.error].filter(
    (error) => error instanceof Error,
  );

  async function exportMembers() {
    setExporting(true);
    setExportError('');
    try {
      const blob = await dashboardApi.exportMembersCsv({
        ...(isSystemAdmin ? { familyId } : {}),
        ...(branchId ? { branchId } : {}),
      });
      saveBlob(blob, datedFileName('members', 'csv'));
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Không xuất được CSV.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <h1 className="text-page-title lg:sr-only">Thống kê</h1>
      <div className="space-y-5">
      {/* Mô tả, bộ lọc và nút xuất cùng một hàng (học từ shadcn-admin features/dashboard/index.tsx). */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <p className="text-body text-text-secondary">
          Theo dõi thành viên, hoạt động cộng đồng và sự kiện trong phạm vi được quản lý.
        </p>
        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          {isSystemAdmin && (
            <label className="flex flex-1 flex-col gap-2 text-label">
              Gia đình
              <select
                className={selectClass}
                value={familyId}
                onChange={(event) => {
                  setSelectedFamily(event.target.value);
                  setSelectedBranch('');
                }}
              >
                {(families.data ?? []).map((family) => (
                  <option key={family.id} value={family.id}>
                    {family.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex flex-1 flex-col gap-2 text-label">
            Chi họ
            <select
              className={selectClass}
              value={branchId}
              onChange={(event) => setSelectedBranch(event.target.value)}
              disabled={branches.isPending || !visibleBranches.length}
            >
              {(!isBranchAdmin || !membership.data?.branchId) && (
                <option value="">Toàn gia đình</option>
              )}
              {visibleBranches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </label>
          <Button fullWidth={false} loading={exporting} disabled={!familyId} onClick={exportMembers}>
            Xuất CSV thành viên
          </Button>
        </div>
      </div>

      {exportError && (
        <p
          role="alert"
          className="rounded-card border border-error bg-error-soft p-4 text-body text-error"
        >
          Không xuất được CSV: {exportError}
        </p>
      )}

      {errors.map((error) => (
        <p
          key={error.message}
          role="alert"
          className="rounded-card border border-error bg-error-soft p-4 text-body text-error"
        >
          Không tải được dashboard: {error.message}
        </p>
      ))}
      {(families.isLoading || statistics.isLoading) && (
        <p className="text-body text-text-secondary">Đang tải số liệu...</p>
      )}

      {data && (
        <>
          <section aria-label="Số liệu chính" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi label="Tổng thành viên" icon={Users} value={data.totalMembers.toLocaleString('vi-VN')} note="Bao gồm thành viên đã mất" />
            <Kpi label="Số đời" icon={Layers} value={String(generations)} note="Số thế hệ có thành viên" />
            <Kpi label="Bài đăng tuần gần nhất" icon={MessageSquare} value={String(lastWeek)}
              note={weekDiff === null ? 'Chưa đủ số liệu để so sánh' : `${weekDiff >= 0 ? '+' : ''}${weekDiff} so với tuần trước`} />
            <Kpi label="Sự kiện sắp tới" icon={Calendar} value={String(data.upcomingEvents.length)} note="Sự kiện gần nhất" />
          </section>

          <div role="tablist" aria-label="Nhóm thống kê" className="inline-flex gap-1 rounded-card bg-surface-muted p-1">
            {([['members', 'Thành viên'], ['activity', 'Hoạt động']] as const).map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)}
                className={`min-h-11 rounded-control px-4 text-label focus-visible:outline-2 focus-visible:outline-info ${
                  tab === value ? 'bg-surface font-semibold text-text-primary shadow-card' : 'text-text-secondary hover:text-text-primary'}`}>
                {label}
              </button>
            ))}
          </div>

          {tab === 'members' ? (
          <div role="tabpanel" aria-label="Thành viên" className="grid gap-5 lg:grid-cols-2">
            <Card title="Thành viên theo thế hệ">
              {chartEmpty(
                data,
                data.generationStats.map((item) => item.count),
              ) ? (
                <p className="py-10 text-center text-body text-text-secondary">
                  Chưa có dữ liệu thế hệ.
                </p>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.generationStats}
                      margin={{ top: 20, right: 12, bottom: 8, left: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis
                        dataKey="generation"
                        tickFormatter={(value: number) => `Đời ${value}`}
                      />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar
                        dataKey="count"
                        name="Thành viên"
                        fill={chartColors[0]}
                        radius={[5, 5, 0, 0]}
                      >
                        <LabelList dataKey="count" position="top" className="fill-text-primary text-caption" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
            <Card title="Thành viên theo độ tuổi">
              {chartEmpty(
                data,
                data.ageStats.map((item) => item.count),
              ) ? (
                <p className="py-10 text-center text-body text-text-secondary">
                  Chưa có dữ liệu độ tuổi.
                </p>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.ageStats}
                      margin={{ top: 20, right: 12, bottom: 8, left: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="ageRange" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar
                        dataKey="count"
                        name="Thành viên"
                        fill={chartColors[0]}
                        radius={[5, 5, 0, 0]}
                      >
                        <LabelList dataKey="count" position="top" className="fill-text-primary text-caption" />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
            <Card title="Nghề nghiệp" description="Không bao gồm hồ sơ của trẻ dưới 16 tuổi.">
              {chartEmpty(
                data,
                data.professionStats.map((item) => item.count),
              ) ? (
                <p className="py-10 text-center text-body text-text-secondary">
                  Chưa có hồ sơ nghề nghiệp.
                </p>
              ) : (
                <RankList items={data.professionStats.map((item) => [item.jobTitle, item.count] as const)} />
              )}
              <FullList items={data.professionStats.map((item) => [item.jobTitle, item.count] as const)} unit="nghề" />
            </Card>
            <Card title="Nơi ở" description="Không bao gồm hồ sơ của trẻ dưới 16 tuổi.">
              {chartEmpty(
                data,
                data.locationStats.map((item) => item.count),
              ) ? (
                <p className="py-10 text-center text-body text-text-secondary">
                  Chưa có dữ liệu nơi ở.
                </p>
              ) : (
                <RankList items={data.locationStats.map((item) => [item.location, item.count] as const)} />
              )}
              <FullList items={data.locationStats.map((item) => [item.location, item.count] as const)} unit="nơi ở" />
            </Card>
            <Card title="Cơ cấu giới tính" className="lg:col-span-2">
              {chartEmpty(
                data,
                genderData.map((item) => item.value),
              ) ? (
                <p className="py-10 text-center text-body text-text-secondary">
                  Chưa có dữ liệu giới tính.
                </p>
              ) : (
                <div className="flex flex-col items-center gap-4 md:flex-row md:justify-center md:gap-8">
                  <div className="relative h-56 w-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={genderData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={90} paddingAngle={2}>
                          {genderData.map((item, index) => (
                            <Cell key={item.name} fill={chartColors[index]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                    {/* Tổng ở giữa vành (học từ chart-pie-donut-text.tsx của shadcn/ui). */}
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-3xl font-semibold text-text-primary">{genderTotal}</span>
                      <span className="text-caption text-text-secondary">thành viên</span>
                    </div>
                  </div>
                  <ul className="space-y-2">
                    {genderData.map((item, index) => (
                      <li key={item.name} className="flex items-center gap-2 text-body">
                        <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: chartColors[index] }} />
                        <span className="font-semibold">{item.name}</span>
                        <span className="text-text-secondary">
                          {item.value} · {Math.round((item.value / genderTotal) * 100)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>
          ) : (
          <div role="tabpanel" aria-label="Hoạt động" className="grid gap-5 lg:grid-cols-7">
            <div className="min-w-0 lg:col-span-4">
            <Card title="Bài đăng theo tuần" description={`8 tuần gần nhất, theo múi giờ Việt Nam. Tổng: ${weeks.reduce((sum, week) => sum + week.postCount, 0)} bài.`}>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.weeklyPosts}
                    margin={{ top: 20, right: 12, bottom: 8, left: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="weekStart"
                      tickFormatter={(value: string) =>
                        new Intl.DateTimeFormat('vi-VN', {
                          timeZone: 'Asia/Ho_Chi_Minh',
                          day: '2-digit',
                          month: '2-digit',
                        }).format(new Date(value))
                      }
                    />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="postCount" name="Bài đăng" fill={chartColors[0]} radius={[5, 5, 0, 0]}>
                      <LabelList dataKey="postCount" position="top" className="fill-text-primary text-caption" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            </div>
            <div className="min-w-0 lg:col-span-3">
            <Card title="Sự kiện sắp tới">
              {data.upcomingEvents.length ? (
                <ul className="divide-y divide-border">
                  {data.upcomingEvents.map((event) => (
                    <li key={event.id} className="py-3 first:pt-0 last:pb-0">
                      <p className="font-semibold">{event.title}</p>
                      <p className="mt-1 text-caption text-text-secondary">
                        {dateFormatter.format(new Date(event.startAt))}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-10 text-center text-body text-text-secondary">
                  Chưa có sự kiện sắp tới.
                </p>
              )}
            </Card>
            </div>
          </div>
          )}
        </>
      )}
    </div>
    </>
  );
}
