// Màn chi tiết của Di sản (SCRUM-92): đọc câu chuyện, xem ảnh hoặc tài liệu phóng to. Màn của stack để có nút quay lại.
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { ErrorPanel } from '../components/community-ui';
import { AuthImage, formatDate } from '../components/heritage-ui';
import { confirmAction, ErrorText } from '../components/form-ui';
import { Button, Card, Loading, Notice, Screen } from '../components/ui';
import type { RootStackParamList } from '../navigation/types';
import { API_BASE_URL, ApiError } from '../services/api';
import { heritageApi, heritageManageApi } from '../services/heritage';
import { useFamilyScope } from '../session/FamilyScope';
import { tokenStorage } from '../services/token-storage';
import { colors, spacing, text } from '../theme';
import { DocumentManagePanel, StoryManagePanel } from './ContentManageScreens';
import { AiSummaryPanel } from '../components/ai-ui';

export function StoryDetailScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'StoryDetail'>) {
  const story = useQuery({
    queryKey: ['heritage', 'story', route.params.storyId],
    queryFn: () => heritageApi.story(route.params.storyId),
  });
  if (story.isPending) return <Loading />;
  if (story.isError) {
    return (
      <Screen>
        <ErrorPanel error={story.error} retry={() => story.refetch()} />
      </Screen>
    );
  }
  const s = story.data;
  return (
    <Screen>
      <Card title={s.title} description={`${s.authorName} · ${formatDate(s.createdAt)}`}>
        <Text style={[text.body, { color: colors.textPrimary }]}>{s.content}</Text>
      </Card>
      <AiSummaryPanel sourceType="STORY" sourceId={s.id} />
      <StoryManagePanel
        storyId={s.id}
        authorId={s.authorId}
        stack={navigation}
        onDeleted={() => navigation.goBack()}
      />
    </Screen>
  );
}

/**
 * Tài liệu di sản chỉ là ảnh hoặc PDF (conventions.md mục tải tệp). Không hiện được bằng Image thì là PDF: tải qua API
 * media có kiểm quyền vào bộ nhớ đệm rồi mở trình xem của máy (SCRUM-109).
 */
async function openPdf(mediaId: string, title: string) {
  const access = tokenStorage.getAccess();
  if (!access) throw new Error('Phiên đăng nhập đã hết, vui lòng đăng nhập lại.');
  const file = await File.downloadFileAsync(
    `${API_BASE_URL}/api/v1/media/${encodeURIComponent(mediaId)}/content`,
    new File(Paths.cache, `${mediaId}.pdf`),
    { headers: { Authorization: `Bearer ${access}` }, idempotent: true },
  );
  await File.preview(file, { title, mimeType: 'application/pdf' });
}

/** Xem ảnh phóng to (thư viện ảnh) hoặc tài liệu trong kho lưu trữ; tài liệu PDF mở bằng trình xem của máy. */
export function PhotoViewerScreen({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'PhotoViewer'>) {
  const { document, documentId, gallery } = route.params;
  const { width, height } = useWindowDimensions();
  const scope = useFamilyScope();
  const cache = useQueryClient();
  // Album: lướt ‹ ›, trình chiếu như hộp xem ảnh của web; ảnh lẻ (tài liệu) thì chỉ có một.
  const items = gallery ?? [{ mediaId: route.params.mediaId, title: route.params.title }];
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      items.findIndex((x) => x.mediaId === route.params.mediaId),
    ),
  );
  const [slideshow, setSlideshow] = useState(false);
  const { mediaId, title } = items[index] ?? items[0];
  const navigable = items.length > 1;
  const [failed, setFailed] = useState(false);
  const pdf = useMutation({ mutationFn: () => openPdf(mediaId, title) });
  useEffect(() => {
    if (!slideshow || items.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % items.length), 3500);
    return () => clearInterval(timer);
  }, [slideshow, items.length]);
  const removePhoto = useMutation({
    mutationFn: () => heritageManageApi.deletePhoto(mediaId),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['heritage', 'photos'] });
      navigation.goBack();
    },
  });
  const move = (delta: number) => {
    setSlideshow(false);
    removePhoto.reset();
    setIndex((i) => (i + delta + items.length) % items.length);
  };
  const smallButton = (label: string, onPress: () => void, a11y?: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      onPress={onPress}
      style={{
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 6,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        backgroundColor: colors.surface,
      }}
    >
      <Text style={[text.label, { color: colors.textPrimary }]}>{label}</Text>
    </Pressable>
  );
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.page, gap: 12 }}
      maximumZoomScale={4}
      minimumZoomScale={1}
    >
      <Text style={[text.sectionTitle, { color: colors.textPrimary }]}>{title}</Text>
      {gallery ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Text
            accessibilityLiveRegion="polite"
            style={[text.label, { color: colors.textSecondary }]}
          >
            {index + 1} / {items.length}
          </Text>
          <View style={{ flex: 1 }} />
          {navigable
            ? smallButton(slideshow ? 'Tạm dừng' : 'Trình chiếu', () => setSlideshow((v) => !v))
            : null}
          {scope.isAdmin
            ? smallButton('Xóa ảnh', () =>
                confirmAction(
                  'Xóa ảnh?',
                  'Xóa ảnh này khỏi album dòng họ? Ảnh đang gắn với tài liệu lịch sử thì không xóa được.',
                  () => removePhoto.mutate(),
                  'Xóa ảnh',
                ),
              )
            : null}
        </View>
      ) : null}
      {removePhoto.isError ? (
        removePhoto.error instanceof ApiError && removePhoto.error.code === 'CONFLICT_001' ? (
          <Notice
            variant="error"
            title="Không xóa được ảnh"
            message="Ảnh đang được dùng cho một tài liệu lịch sử, hãy gỡ khỏi tài liệu trước khi xóa."
          />
        ) : (
          <ErrorText error={removePhoto.error} />
        )
      ) : null}
      {documentId ? (
        <>
          <AiSummaryPanel sourceType="DOCUMENT" sourceId={documentId} />
          <DocumentManagePanel
            documentId={documentId}
            stack={navigation}
            onDeleted={() => navigation.goBack()}
          />
        </>
      ) : null}
      {failed && document ? (
        <View style={{ gap: 8 }}>
          <Notice
            variant="info"
            title="Tài liệu PDF"
            message="Mở bằng trình xem PDF của điện thoại."
          />
          <Button title="Mở tài liệu" loading={pdf.isPending} onPress={() => pdf.mutate()} />
          {pdf.isError ? (
            <Notice
              variant="error"
              title="Không mở được tài liệu"
              message={pdf.error instanceof Error ? pdf.error.message : 'Vui lòng thử lại.'}
            />
          ) : null}
        </View>
      ) : null}
      <View style={failed && document ? { display: 'none' } : undefined}>
        <AuthImage
          key={mediaId}
          mediaId={mediaId}
          label={title}
          resizeMode="contain"
          onFail={() => setFailed(true)}
          style={{ width: width - spacing.page * 2, height: height * 0.7, borderRadius: 6 }}
        />
      </View>
      {navigable ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {smallButton('‹ Ảnh trước', () => move(-1), 'Ảnh trước')}
          {smallButton('Ảnh sau ›', () => move(1), 'Ảnh sau')}
        </View>
      ) : null}
    </ScrollView>
  );
}
