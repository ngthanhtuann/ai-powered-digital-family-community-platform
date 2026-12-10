import dagre from 'dagre';
import type { TreeEdge, TreeNode } from '@/services/genealogy';

export type XY = { x: number; y: number };
const GAP = 64; // đủ chỗ cho nhãn "đã ly hôn" trên dây vợ chồng

/**
 * Vợ/chồng không có cha mẹ trên cây (người kết hôn vào dòng họ) được đặt cạnh người kia, cùng hàng.
 * Trả về map khách -> chủ; người còn lại tự có vị trí theo cha mẹ.
 */
export function spouseAnchors(nodes: TreeNode[], edges: TreeEdge[], rootId?: string): Map<string, string> {
  const ids = new Set(nodes.map((n) => n.id));
  const hasParent = new Set(
    edges.filter((e) => e.type === 'PARENT_CHILD' && ids.has(e.source)).map((e) => e.target),
  );
  const anchors = new Map<string, string>();
  const hosts = new Set<string>();
  for (const e of edges) {
    const s = e.source ?? '';
    const t = e.target ?? '';
    if (e.type !== 'MARRIAGE' || !ids.has(s) || !ids.has(t)) continue;
    let host: string;
    if (!hasParent.has(t) && hasParent.has(s)) host = s;
    else if (!hasParent.has(s) && hasParent.has(t)) host = t;
    else if (!hasParent.has(s) && !hasParent.has(t)) host = s === rootId ? s : t === rootId ? t : s < t ? s : t;
    else continue; // cả hai đều có cha mẹ trên cây: mỗi người đứng ở nhánh của mình
    const guest = host === s ? t : s;
    if (anchors.has(guest) || hosts.has(guest) || anchors.has(host)) continue;
    anchors.set(guest, host);
    hosts.add(host);
  }
  return anchors;
}

/** Bố cục dagre từ trên xuống (thế hệ trên ở trên); trả về góc trên trái của từng node. */
export function layoutTree(
  nodes: TreeNode[], edges: TreeEdge[], anchors: Map<string, string>, width: number, height: number,
): Map<string, XY> {
  const guests = new Map<string, string[]>();
  anchors.forEach((host, guest) => guests.set(host, [...(guests.get(host) ?? []), guest]));

  // Vợ/chồng cũ (ly hôn, góa) đứng bên trái, vợ/chồng hiện tại bên phải người trong tộc, để dây hôn nhân không cắt qua khung khác.
  const status = new Map<string, string>();
  for (const e of edges) {
    if (e.type !== 'MARRIAGE') continue;
    status.set(`${e.source}|${e.target}`, e.status ?? '');
    status.set(`${e.target}|${e.source}`, e.status ?? '');
  }
  const isFormer = (host: string, guest: string) => (status.get(`${host}|${guest}`) ?? 'MARRIED') !== 'MARRIED';

  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'TB', nodesep: 48, ranksep: 80 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) {
    const id = n.id ?? '';
    if (anchors.has(id)) continue;
    const extra = guests.get(id)?.length ?? 0;
    g.setNode(id, { width: width + extra * (width + GAP), height });
  }
  // SCRUM-142: thêm cạnh theo thứ tự con trong nodes (server xếp anh em theo ngày sinh) để con cả đứng trước.
  const order = new Map(nodes.map((n, i) => [n.id ?? '', i]));
  const parentEdges = edges.filter((e) => e.type === 'PARENT_CHILD')
    .sort((a, b) => (order.get(a.target ?? '') ?? 0) - (order.get(b.target ?? '') ?? 0));
  for (const e of parentEdges) {
    const source = anchors.get(e.source ?? '') ?? e.source ?? '';
    const target = e.target ?? '';
    if (source !== target && g.hasNode(source) && g.hasNode(target)) g.setEdge(source, target);
  }
  dagre.layout(g);

  const positions = new Map<string, XY>();
  for (const id of g.nodes()) {
    const box = g.node(id);
    const left = box.x - box.width / 2;
    const top = box.y - height / 2;
    const all = guests.get(id) ?? [];
    const former = all.filter((guest) => isFormer(id, guest));
    const current = all.filter((guest) => !isFormer(id, guest));
    const step = width + GAP;
    former.forEach((guest, i) => positions.set(guest, { x: left + i * step, y: top }));
    positions.set(id, { x: left + former.length * step, y: top });
    current.forEach((guest, i) => positions.set(guest, { x: left + (former.length + i + 1) * step, y: top }));
  }
  return positions;
}

/**
 * Chế độ "Theo một người" (học từ family-chart calculateTree: main_id, ancestry_depth, progeny_depth, show_siblings_of_main):
 * tổ tiên `up` đời, anh chị em, con cháu `down` đời; người ở dòng dưới kèm vợ/chồng để con có đủ cha mẹ.
 */
export function personView(edges: TreeEdge[], centerId: string, up: number, down: number): Set<string> {
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const spousesOf = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, value: string) => map.set(key, [...(map.get(key) ?? []), value]);
  for (const e of edges) {
    const [s, t] = [e.source ?? '', e.target ?? ''];
    if (e.type === 'PARENT_CHILD') { add(parentsOf, t, s); add(childrenOf, s, t); }
    else if (e.type === 'MARRIAGE') { add(spousesOf, s, t); add(spousesOf, t, s); }
  }
  const shown = new Set([centerId]);
  let level = [centerId];
  for (let i = 0; i < up; i++) {
    level = level.flatMap((id) => parentsOf.get(id) ?? []);
    level.forEach((id) => shown.add(id));
  }
  if (up > 0) (parentsOf.get(centerId) ?? []).flatMap((p) => childrenOf.get(p) ?? []).forEach((id) => shown.add(id));
  const line = [centerId];
  level = [centerId];
  for (let i = 0; i < down; i++) {
    level = level.flatMap((id) => childrenOf.get(id) ?? []);
    line.push(...level);
  }
  line.forEach((id) => { shown.add(id); (spousesOf.get(id) ?? []).forEach((s) => shown.add(s)); });
  return shown;
}

/** Người bị ẩn khi thu các nhánh trong collapsed: hậu duệ, và vợ/chồng không có cha mẹ của người bị ẩn. */
export function hiddenByCollapse(edges: TreeEdge[], collapsed: Set<string>): Set<string> {
  const children = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const e of edges) {
    if (e.type !== 'PARENT_CHILD') continue;
    children.set(e.source ?? '', [...(children.get(e.source ?? '') ?? []), e.target ?? '']);
    hasParent.add(e.target ?? '');
  }
  const hidden = new Set<string>();
  const stack = [...collapsed].flatMap((id) => children.get(id) ?? []);
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (hidden.has(id)) continue;
    hidden.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  for (const e of edges) {
    if (e.type !== 'MARRIAGE') continue;
    const [s, t] = [e.source ?? '', e.target ?? ''];
    if (hidden.has(s) && !hasParent.has(t)) hidden.add(t);
    if (hidden.has(t) && !hasParent.has(s)) hidden.add(s);
  }
  return hidden;
}
