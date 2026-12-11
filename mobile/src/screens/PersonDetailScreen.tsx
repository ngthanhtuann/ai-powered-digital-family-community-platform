// Thông tin một thành viên khi chạm trên cây: ảnh, họ tên, năm sinh – mất, nghề, quan hệ trong cây (UC-GEN-06; SCRUM-90).
// Là màn của stack (không dùng Modal) để thanh trạng thái Android do app quản lý và có nút quay lại chuẩn.
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { ErrorPanel, formatWhen } from '../components/community-ui';
import {
  ActionMenu,
  confirmAction,
  ErrorText,
  Segmented,
  type ActionMenuItem,
} from '../components/form-ui';
import { GENDER_LABEL, PersonAvatar } from '../components/genealogy-ui';
import { Button, Card, Screen } from '../components/ui';
import type { RootStackParamList } from '../navigation/types';
import { ApiError } from '../services/api';
import { communityApi, scopeLabel } from '../services/community';
import {
  genealogyApi,
  genealogyManageApi,
  lifeSpan,
  type Person,
  type TreeData,
  type TreeNode,
} from '../services/genealogy';
import { heritageApi } from '../services/heritage';
import {
  hasBothParents,
  mergeGraph,
  relativesOf,
  spouseRefs,
  type Graph,
} from '../services/genealogy-tree';
import { useFamilyScope } from '../session/FamilyScope';
import { DeathReportBox } from './GenealogyManageScreens';
import { colors, text } from '../theme';

const TABS = [
  { value: 'family', label: 'Gia đình' },
  { value: 'about', label: 'Giới thiệu' },
  { value: 'life', label: 'Dòng đời' },
  { value: 'posts', label: 'Bài đăng' },
] as const;
type Tab = (typeof TABS)[number]['value'];
const KIND_NOTE: Record<string, string> = { ADOPTED: 'nuôi', STEP: 'kế' };

/** Anh chị em: con của cha/mẹ mình, trừ mình (như relativesOf của web). */
function siblingsOf(graph: Graph, id: string): TreeNode[] {
  const ids = new Set<string>();
  for (const pe of graph.parents.get(id) ?? []) {
    for (const ce of graph.children.get(pe.source as string) ?? []) {
      if (ce.target !== id) ids.add(ce.target as string);
    }
  }
  return [...ids].flatMap((sid) => (graph.nodes.has(sid) ? [graph.nodes.get(sid)!] : []));
}

/** Mốc đời người ghép từ dữ liệu có sẵn: sinh, các con ra đời, mất (như lifeEvents của web). */
function lifeEvents(p: Person, graph: Graph, id: string) {
  const birth = p.birthDate ? Number(p.birthDate.slice(0, 4)) : p.birthYear;
  const events: { year: number; text: string }[] = [];
  if (birth)
    events.push({ year: birth, text: `Sinh ra${p.birthplace ? ` tại ${p.birthplace}` : ''}` });
  for (const e of graph.children.get(id) ?? []) {
    const child = graph.nodes.get(e.target as string);
    if (child?.birthYear) {
      const kind = e.kind ? KIND_NOTE[e.kind] : undefined;
      events.push({
        year: child.birthYear,
        text: `${kind ? `Con ${kind}` : 'Con'} ${child.fullName} ra đời`,
      });
    }
  }
  const death = p.deathDate ? Number(p.deathDate.slice(0, 4)) : undefined;
  if (death)
    events.push({
      year: death,
      text: `Mất${p.burialPlace ? `, an táng tại ${p.burialPlace}` : ''}`,
    });
  return events
    .sort((a, b) => a.year - b.year)
    .map((e) => ({ ...e, age: birth ? e.year - birth : undefined }));
}

/** Thẻ người thân: ảnh, tên, năm sinh, ghi chú; bấm để mở trang cá nhân (hồ sơ đã khóa thì không mở). */
function RelativeChip({
  node,
  note,
  onOpen,
}: {
  node: TreeNode;
  note?: string;
  onOpen: (id: string) => void;
}) {
  const meta = [node.birthYear, note].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mở trang cá nhân ${node.fullName}`}
      disabled={node.locked}
      onPress={() => node.id && onOpen(node.id)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 44,
        paddingVertical: 4,
        paddingLeft: 4,
        paddingRight: 12,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        opacity: node.locked ? 0.6 : 1,
      }}
    >
      <PersonAvatar
        name={node.fullName}
        gender={node.gender}
        mediaId={node.avatarMediaId}
        size={32}
      />
      <Text style={[text.body, { color: colors.textPrimary }]}>{node.fullName}</Text>
      {meta ? <Text style={[text.caption, { color: colors.textSecondary }]}>{meta}</Text> : null}
    </Pressable>
  );
}

export function PersonDetailScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'PersonDetail'>) {
  const { personId } = route.params;
  const scope = useFamilyScope();
  const familyId = scope.familyId;
  const myUserId = scope.userId;
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('family');
  // Cả cây dòng họ để có đủ cha mẹ, anh chị em, con (như web), gộp với phần cây đã tải ở màn Cây gia phả.
  useQuery({
    queryKey: ['tree', familyId, 'full'],
    queryFn: () => genealogyApi.tree(familyId as string, { depth: 10 }),
    enabled: Boolean(familyId),
  });
  const remove = useMutation({
    mutationFn: () => genealogyManageApi.deletePerson(personId),
    onSuccess: async () => {
      await Promise.all(
        ['tree', 'members', 'persons'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
      navigation.goBack();
    },
  });
  const person = useQuery({
    queryKey: ['person', personId],
    queryFn: () => genealogyApi.person(personId),
  });
  const profession = useQuery({
    queryKey: ['profession-profile', personId],
    // Chưa có hồ sơ nghề (404) hoặc không được xem, ví dụ trẻ dưới 16 tuổi với MEMBER (403): không hiện, không báo lỗi.
    queryFn: () =>
      genealogyApi.professionProfile(personId).catch((e: unknown) => {
        if (e instanceof ApiError && (e.status === 404 || e.status === 403)) return null;
        throw e;
      }),
  });
  const education = useQuery({
    queryKey: ['education-profile', personId],
    // Như hồ sơ nghề: chưa có (404) hoặc không được xem (403) thì không hiện (SCRUM-92).
    queryFn: () =>
      heritageApi.educationProfile(personId).catch((e: unknown) => {
        if (e instanceof ApiError && (e.status === 404 || e.status === 403)) return null;
        throw e;
      }),
  });
  // Bài đăng của người đã gắn tài khoản, như trang cá nhân trên web (SCRUM-127).
  const authorId = person.data?.userId ?? null;
  const posts = useQuery({
    queryKey: ['posts', 'author', authorId],
    enabled: Boolean(authorId),
    queryFn: () => communityApi.postsByAuthor(authorId!, 0),
  });
  // Quan hệ lấy từ phần cây đã tải ở màn Cây gia phả (bộ nhớ đệm React Query), không gọi API thêm.
  const trees = queryClient
    .getQueriesData<TreeData>({ queryKey: ['tree', familyId] })
    .map(([, data]) => data);
  const graph = mergeGraph(trees);
  const relatives = relativesOf(graph, personId);
  const spouses = spouseRefs(graph, personId);
  const me = useQuery({ queryKey: ['person', 'me'], queryFn: genealogyApi.myPerson, retry: false });
  // Người tổ là gốc mặc định của cây: thêm con trai cho người tổ thì gợi ý lập chi mới (BR-GEN-30).
  const top = useQuery({
    queryKey: ['tree', familyId, 'top'],
    queryFn: () => genealogyApi.tree(familyId as string, { depth: 1 }),
    enabled: Boolean(familyId) && scope.isAdmin,
  });

  if (person.isLoading) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }
  if (person.isError || !person.data) {
    return (
      <Screen>
        <ErrorPanel error={person.error} retry={() => person.refetch()} />
      </Screen>
    );
  }
  const p = person.data;
  const pick = () => ({ id: p.id ?? personId, name: p.fullName ?? '', at: Date.now() });
  const rows: [string, string | null | undefined][] = [
    ['Giới tính', p.gender ? GENDER_LABEL[p.gender] : null],
    ['Năm sinh – mất', lifeSpan(p.birthYear, p.isDeceased, p.deathDate) || null],
    ['Nơi sinh', p.birthplace],
    ['Nơi ở hiện tại', p.currentProvince],
    [
      'Ngày mất',
      p.isDeceased && p.deathDate
        ? `${p.deathDate.split('-').reverse().join('/')}${p.deathTime ? ` lúc ${p.deathTime}` : ''}`
        : null,
    ],
    ['Nơi an táng', p.isDeceased ? p.burialPlace : null],
    [
      'Nghề nghiệp',
      profession.data
        ? [profession.data.jobTitle, profession.data.company, profession.data.workLocation]
            .filter(Boolean)
            .join(' · ')
        : null,
    ],
    [
      'Học vấn',
      education.data
        ? [
            education.data.school,
            education.data.degree,
            education.data.graduationYear ? `tốt nghiệp ${education.data.graduationYear}` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : null,
    ],
  ];

  const isMe = Boolean(authorId && authorId === myUserId);
  const parentsOf = (graph.parents.get(personId) ?? []).flatMap((e) =>
    graph.nodes.has(e.source as string)
      ? [
          {
            node: graph.nodes.get(e.source as string)!,
            note: e.kind ? KIND_NOTE[e.kind] : undefined,
          },
        ]
      : [],
  );
  const childrenOf = (graph.children.get(personId) ?? []).flatMap((e) =>
    graph.nodes.has(e.target as string)
      ? [
          {
            node: graph.nodes.get(e.target as string)!,
            note: e.kind ? `con ${KIND_NOTE[e.kind]}` : undefined,
          },
        ]
      : [],
  );
  const spouseNodes = spouses.flatMap((s) =>
    graph.nodes.has(s.id)
      ? [
          {
            node: graph.nodes.get(s.id)!,
            note:
              s.status === 'DIVORCED' ? 'đã ly hôn' : s.status === 'WIDOWED' ? 'góa' : undefined,
          },
        ]
      : [],
  );
  const groups: { title: string; items: { node: TreeNode; note?: string }[] }[] = [
    { title: 'Cha mẹ', items: parentsOf },
    { title: 'Vợ/chồng', items: spouseNodes },
    { title: 'Anh chị em', items: siblingsOf(graph, personId).map((node) => ({ node })) },
    { title: 'Con', items: childrenOf },
  ];
  const open = (id: string) => navigation.push('PersonDetail', { personId: id });
  const actions: ActionMenuItem[] = [
    // BR-GEN-20: chính chủ sửa hồ sơ của mình; quản trị sửa hồ sơ chưa có tài khoản (canEdit do backend tính).
    ...(isMe
      ? [{ label: 'Chỉnh sửa hồ sơ', onSelect: () => navigation.push('EditProfile', { personId }) }]
      : p.canEdit
        ? [{ label: 'Sửa hồ sơ', onSelect: () => navigation.push('PersonForm', { personId }) }]
        : []),
    ...(p.canManage
      ? [
          {
            label: p.isDeceased ? 'Sửa thông tin mất / báo nhầm' : 'Báo mất',
            onSelect: () => navigation.push('DeathForm', { personId }),
          },
        ]
      : []),
    ...(p.canManage && p.userId && !p.isDeceased
      ? [
          {
            label: 'Thay tài khoản (mất tài khoản)',
            onSelect: () => navigation.push('ReplaceAccount', { personId }),
          },
        ]
      : []),
    {
      label: 'Xem nhánh từ người này',
      onSelect: () => navigation.popTo('App', { screen: 'FamilyTree', params: { root: pick() } }),
    },
    {
      label: 'Tra cách xưng hô với người khác',
      onSelect: () =>
        navigation.popTo('App', { screen: 'Relationship', params: { a: pick(), clearB: true } }),
    },
    ...(p.canManage
      ? [
          {
            label: 'Xóa hồ sơ',
            danger: true,
            separated: true,
            onSelect: () =>
              confirmAction(
                'Xóa hồ sơ?',
                `Hồ sơ “${p.fullName}” sẽ bị xóa khỏi gia phả. Người còn quan hệ cha mẹ, con cái hoặc hôn nhân thì phải gỡ các quan hệ đó trước.`,
                () => remove.mutate(),
                'Xóa hồ sơ',
              ),
          },
        ]
      : []),
  ];
  const life = lifeEvents(p, graph, personId);

  return (
    <Screen>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <PersonAvatar name={p.fullName} gender={p.gender} mediaId={p.avatarMediaId} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={[text.sectionTitle, { color: colors.textPrimary }]}>{p.fullName}</Text>
            <Text style={[text.caption, { color: colors.textSecondary }]}>
              {[lifeSpan(p.birthYear, p.isDeceased, p.deathDate), p.isDeceased && 'Đã mất']
                .filter(Boolean)
                .join(' · ') || 'Chưa có năm sinh'}
            </Text>
          </View>
          <ActionMenu label={`Thao tác với hồ sơ ${p.fullName}`} items={actions} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button
            title="Hỏi trợ lý AI về người này"
            variant="secondary"
            onPress={() =>
              navigation.popTo('App', {
                screen: 'AiChat',
                params: { q: `Kể cho tôi nghe về ${p.fullName}` },
              })
            }
          />
        </View>
        <ErrorText error={remove.error} />
      </Card>
      <DeathReportBox
        person={p}
        onReport={() => navigation.push('DeathReportForm', { personId })}
        onFamilyRoles={() => navigation.popTo('App', { screen: 'FamilyRoles' })}
      />
      <Segmented
        label="Mục của trang cá nhân"
        value={tab}
        onChange={setTab}
        options={TABS.map((x) => ({ value: x.value, label: x.label }))}
      />
      {tab === 'family' ? (
        <>
          <Card title="Gia đình">
            {groups.every((g) => g.items.length === 0) ? (
              <Text style={[text.body, { color: colors.textSecondary }]}>
                {relatives.length === 0 ? 'Đang tải hoặc chưa có người thân trong cây.' : ''}
              </Text>
            ) : null}
            {groups
              .filter((g) => g.items.length > 0)
              .map((g) => (
                <View key={g.title} style={{ gap: 6 }}>
                  <Text style={[text.label, { color: colors.textSecondary }]}>{g.title}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {g.items.map((r) => (
                      <RelativeChip key={r.node.id} node={r.node} note={r.note} onOpen={open} />
                    ))}
                  </View>
                </View>
              ))}
          </Card>
          {p.canManage ? (
            <Card title="Thêm người thân">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {(['child', 'parent', 'spouse'] as const)
                  .filter((mode) => mode !== 'parent' || !hasBothParents(graph, personId))
                  .map((mode) => (
                    <Button
                      key={mode}
                      title={
                        mode === 'child' ? '+ Con' : mode === 'parent' ? '+ Cha/mẹ' : '+ Vợ/chồng'
                      }
                      variant="secondary"
                      onPress={() =>
                        navigation.push('RelativeForm', {
                          personId,
                          mode,
                          spouses,
                          canFoundBranch: top.data?.rootId === personId,
                        })
                      }
                    />
                  ))}
              </View>
            </Card>
          ) : null}
          {spouses.length ? (
            <Card title="Hôn nhân">
              {spouses.map((s) => (
                <View key={s.marriageId} style={{ gap: 8 }}>
                  <Text style={[text.body, { color: colors.textPrimary }]}>
                    {s.name} ·{' '}
                    {s.status === 'MARRIED'
                      ? 'đang kết hôn'
                      : s.status === 'DIVORCED'
                        ? 'đã ly hôn'
                        : 'góa'}
                  </Text>
                  {/* BR-GEN-28: trưởng họ, trưởng chi hoặc chính hai vợ chồng ghi ly hôn. */}
                  {s.status === 'MARRIED' &&
                  !s.deceased &&
                  (scope.isAdmin || personId === me.data?.id || s.id === me.data?.id) ? (
                    <Button
                      title="Ghi ly hôn"
                      variant="secondary"
                      onPress={() =>
                        navigation.push('Divorce', {
                          personId,
                          personName: p.fullName ?? '',
                          spouse: s,
                        })
                      }
                    />
                  ) : null}
                </View>
              ))}
            </Card>
          ) : null}
        </>
      ) : null}
      {tab === 'about' ? (
        <Card title="Giới thiệu">
          {rows
            .filter(([, value]) => Boolean(value))
            .map(([label, value]) => (
              <View key={label} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={[text.label, { color: colors.textSecondary, width: 120 }]}>
                  {label}
                </Text>
                <Text style={[text.body, { color: colors.textPrimary, flex: 1 }]}>{value}</Text>
              </View>
            ))}
          {profession.isLoading || education.isLoading ? (
            <Text style={[text.caption, { color: colors.textSecondary }]}>
              Đang tải nghề nghiệp, học vấn...
            </Text>
          ) : null}
          {p.note ? <Text style={[text.body, { color: colors.textPrimary }]}>{p.note}</Text> : null}
        </Card>
      ) : null}
      {tab === 'life' ? (
        <Card title="Dòng đời">
          {life.length === 0 ? (
            <Text style={[text.body, { color: colors.textSecondary }]}>
              Chưa có mốc nào (cần năm sinh hoặc ngày mất).
            </Text>
          ) : (
            life.map((e, i) => (
              <View key={`${e.year}-${i}`} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ alignItems: 'center', width: 52 }}>
                  <Text style={[text.label, { color: colors.primary }]}>{e.year}</Text>
                  {e.age !== undefined && e.age >= 0 ? (
                    <Text style={[text.caption, { color: colors.textSecondary }]}>
                      {e.age} tuổi
                    </Text>
                  ) : null}
                </View>
                <View
                  style={{
                    flex: 1,
                    borderLeftWidth: 2,
                    borderColor: colors.secondary,
                    paddingLeft: 12,
                    paddingBottom: 12,
                  }}
                >
                  <Text style={[text.body, { color: colors.textPrimary }]}>{e.text}</Text>
                </View>
              </View>
            ))
          )}
        </Card>
      ) : null}
      {tab === 'posts' ? (
        <Card title="Bài đăng">
          {!authorId ? (
            <Text style={[text.body, { color: colors.textSecondary }]}>
              Người này chưa có tài khoản nên chưa có bài đăng.
            </Text>
          ) : null}
          {posts.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
          {posts.isError ? <ErrorPanel error={posts.error} retry={() => posts.refetch()} /> : null}
          {posts.data && posts.data.items.length === 0 ? (
            <Text style={[text.body, { color: colors.textSecondary }]}>Chưa có bài đăng.</Text>
          ) : null}
          {posts.data?.items.map((post) => (
            <Pressable
              key={post.id}
              accessibilityRole="button"
              accessibilityLabel="Xem bài và bình luận"
              onPress={() => navigation.push('PostDetail', { postId: post.id })}
              style={{ gap: 4, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border }}
            >
              <Text style={[text.caption, { color: colors.textSecondary }]}>
                {formatWhen(post.createdAt)} · {scopeLabel(post.branchId, new Map(), post.audience)}
              </Text>
              <Text style={[text.body, { color: colors.textPrimary }]} numberOfLines={6}>
                {post.content}
              </Text>
              <Text style={[text.caption, { color: colors.primary }]}>
                {Object.values(post.reactionCounts).reduce((sum, n) => sum + n, 0)} cảm xúc ·{' '}
                {post.commentCount} bình luận · Xem và bình luận
              </Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
