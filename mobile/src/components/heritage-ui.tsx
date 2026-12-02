import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Image, Pressable, Text, type ImageStyle, type StyleProp } from 'react-native';
import { mediaFileUri } from '../services/api';
import { colors, text } from '../theme';

/** Tải ảnh có kiểm quyền về máy (xem mediaFileUri); `uri` là file:// khi tải xong. */
export function useMediaFile(mediaId?: string | null) {
  const query = useQuery({
    queryKey: ['media-file', mediaId],
    queryFn: () => mediaFileUri(mediaId as string),
    enabled: Boolean(mediaId),
    staleTime: Infinity,
    retry: false,
  });
  return { uri: query.data, failed: query.isError, retry: () => query.refetch() };
}

/**
 * Ảnh media có kiểm tra quyền: gửi Bearer JWT (không có URL public). Backend không có thumbnail nên FlatList chỉ
 * tải ảnh đang hiện (tải lười); lỗi thì hiện ô chạm để thử lại.
 */
export function AuthImage({
  mediaId,
  label,
  style,
  resizeMode = 'cover',
  onFail,
}: {
  mediaId: string;
  label: string;
  style: StyleProp<ImageStyle>;
  resizeMode?: 'cover' | 'contain';
  onFail?: () => void;
}) {
  const file = useMediaFile(mediaId);
  // Tải được nhưng không hiện được thành ảnh (ví dụ tệp PDF) cũng tính là lỗi.
  const [broken, setBroken] = useState(false);
  const failed = file.failed || broken;
  useEffect(() => {
    if (failed) onFail?.();
  }, [failed, onFail]);
  if (failed) {
    return (
      <Pressable
        onPress={() => {
          setBroken(false);
          file.retry();
        }}
        accessibilityRole="button"
        accessibilityLabel={`Thử tải lại ${label}`}
        style={[
          style as object,
          { backgroundColor: colors.surfaceMuted, justifyContent: 'center', alignItems: 'center' },
        ]}
      >
        <Text style={[text.caption, { color: colors.textSecondary, textAlign: 'center' }]}>
          Không xem được · Chạm để thử lại
        </Text>
      </Pressable>
    );
  }
  return (
    <Image
      accessibilityLabel={label}
      source={file.uri ? { uri: file.uri } : undefined}
      resizeMode={resizeMode}
      onError={() => setBroken(true)}
      style={[{ backgroundColor: colors.surfaceMuted }, style]}
    />
  );
}

export function formatDate(value?: string | null) {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('vi-VN');
}
