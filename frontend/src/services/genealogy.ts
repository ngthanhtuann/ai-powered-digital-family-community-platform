import type { components } from '@/services/generated/genealogy';
import { api } from '@/lib/api';

type Schemas = components['schemas'];

export type Family = Schemas['Family'];
export type FamilyInput = Schemas['FamilyInput'];
export type Person = Schemas['Person'];
export type PersonInput = Schemas['PersonInput'];
export type DeathInput = Schemas['DeathInput'];
export type RelativeInput = Schemas['RelativeInput'];
export type BranchHead = Schemas['BranchHead'];
export type BranchInput = Schemas['BranchInput'];
export type AccountCandidate = Schemas['AccountCandidate'];
export type DeathReport = Schemas['DeathReport'];
export type DeathReportInput = Schemas['DeathReportInput'];
export type AccountReplacementInput = Schemas['AccountReplacementInput'];
export type ParentInput = Schemas['ParentInput'];
export type MarriageInput = Schemas['MarriageInput'];
export type MarriageUpdate = Schemas['MarriageUpdate'];
export type ParentChild = Schemas['ParentChild'];
export type Marriage = Schemas['Marriage'];
export type TreeNode = Schemas['TreeNode'];
export type TreeEdge = Schemas['TreeEdge'];
export type TreeData = NonNullable<Schemas['TreeResponse']['data']>;
export type Relationship = NonNullable<Schemas['RelationshipResponse']['data']>;

/** API Gia phả theo genealogy.yaml (UC-GEN-03 đến 08). */
export const genealogyApi = {
  persons: (familyId: string, params: { q?: string; branchId?: string; isDeceased?: boolean; page: number; size: number; sort?: string }) =>
    api.list<Person>(`/families/${familyId}/persons`, params),
  createPerson: (familyId: string, input: PersonInput) => api.post<Person>(`/families/${familyId}/persons`, input),
  updatePerson: (personId: string, input: PersonInput) => api.put<Person>(`/persons/${personId}`, input),
  /** BR-GEN-21: người quản lý báo mất hoặc khôi phục khi báo nhầm. */
  setDeath: (personId: string, input: DeathInput) => api.put<Person>(`/persons/${personId}/death`, input),
  /** BR-GEN-23: thay tài khoản khi người thân mất tài khoản. */
  /** BR-GEN-29: trưởng chi của từng chi (chọn tay hoặc theo dòng); chọn tay kể cả người chưa có tài khoản. */
  /** UC-GEN-02, BR-GEN-30: người lập chi chưa thuộc chi nào thì vào chi. */
  createBranch: (familyId: string, input: BranchInput) => api.post(`/families/${familyId}/branches`, input),
  updateBranch: (branchId: string, input: BranchInput) => api.put(`/branches/${branchId}`, input),
  /** BR-GEN-09: chi còn thành viên hoặc chi con thì 409 GEN_002. */
  deleteBranch: (branchId: string) => api.delete(`/branches/${branchId}`),
  /** UC-GEN-01: sửa cho trưởng họ, SYSTEM_ADMIN; xóa chỉ SYSTEM_ADMIN, còn thành viên thì 409 GEN_001. */
  family: (familyId: string) => api.get<Family>(`/families/${familyId}`),
  updateFamily: (familyId: string, input: FamilyInput) => api.put<Family>(`/families/${familyId}`, input),
  deleteFamily: (familyId: string) => api.delete(`/families/${familyId}`),
  /** BR-GEN-09: còn quan hệ cha-mẹ-con hoặc hôn nhân thì 409 GEN_004. */
  deletePerson: (personId: string) => api.delete(`/persons/${personId}`),
  branchHeads: (familyId: string) => api.get<BranchHead[]>(`/families/${familyId}/branch-heads`),
  setBranchHead: (branchId: string, personId: string | null) => api.put<BranchHead>(`/branches/${branchId}/head`, { personId }),
  /** BR-GEN-26: tạo người thân mới và nối quan hệ trong một lần lưu. */
  addRelative: (personId: string, input: RelativeInput) => api.post<Person>(`/persons/${personId}/relatives`, input),
  /** BR-GEN-24: con ruột báo mất, người khác xác nhận. */
  reportDeath: (personId: string, input: DeathReportInput) => api.post<DeathReport>(`/persons/${personId}/death-reports`, input),
  latestDeathReport: (personId: string) => api.get<DeathReport | null>(`/persons/${personId}/death-reports/latest`),
  confirmDeathReport: (reportId: string) => api.post<DeathReport>(`/death-reports/${reportId}/confirmations`),
  accountCandidates: (personId: string) => api.get<AccountCandidate[]>(`/persons/${personId}/account-candidates`),
  replaceAccount: (personId: string, input: AccountReplacementInput) =>
    api.post<Person>(`/persons/${personId}/account-replacements`, input),
  addParent: (childId: string, input: ParentInput) => api.post<ParentChild>(`/persons/${childId}/parents`, input),
  removeParent: (childId: string, parentId: string) => api.delete(`/persons/${childId}/parents/${parentId}`),
  createMarriage: (input: MarriageInput) => api.post<Marriage>('/marriages', input),
  updateMarriage: (marriageId: string, input: MarriageUpdate) => api.put<Marriage>(`/marriages/${marriageId}`, input),
  deleteMarriage: (marriageId: string) => api.delete(`/marriages/${marriageId}`),
  tree: (familyId: string, params: { rootId?: string; depth?: number } = {}) =>
    api.get<TreeData>(`/families/${familyId}/tree`, params),
  person: (personId: string) => api.get<Person>(`/persons/${personId}`),
  /** Hồ sơ gắn với tài khoản đang đăng nhập; 404 khi chưa gắn (SCRUM-117). */
  myPerson: () => api.get<Person>('/persons/me'),
  relationship: (personA: string, personB: string) => api.get<Relationship>('/relationships', { personA, personB }),
  /** Ảnh qua API có kiểm quyền (tệp không có URL công khai). */
  mediaContent: (mediaId: string) => api.download(`/media/${mediaId}/content`),
  /** Tải ảnh lên hồ sơ (ownerType PERSON), rồi gán làm ảnh đại diện bằng PUT /persons/{id} (SCRUM-119). */
  uploadPersonPhoto: (personId: string, file: File) => {
    const body = new FormData();
    body.set('file', file);
    body.set('ownerType', 'PERSON');
    body.set('ownerId', personId);
    return api.upload<{ id: string }>('/media', body);
  },
};

/** Dữ liệu hồ sơ hiện có thành input đầy đủ: PUT /persons ghi đè mọi trường nên phải gửi lại trường không sửa. */
export function toPersonInput(person: Person): PersonInput {
  return {
    fullName: person.fullName ?? '',
    gender: person.gender ?? 'OTHER',
    birthDate: person.birthDate ?? null,
    birthYear: person.birthDate ? null : person.birthYear ?? null,
    birthplace: person.birthplace ?? null,
    currentProvince: person.currentProvince ?? null,
    currentAddress: person.currentAddress ?? null,
    branchId: person.branchId ?? null,
    isDeceased: person.isDeceased ?? false,
    deathDate: person.deathDate ?? null,
    burialPlace: person.burialPlace ?? null,
    avatarMediaId: person.avatarMediaId ?? null,
    note: person.note ?? null,
  };
}
