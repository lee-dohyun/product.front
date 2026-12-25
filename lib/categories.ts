/**
 * 카테고리 트리 탐색 헬퍼(product.front#116).
 *
 * product.api 의 GET /api/categories 는 평면 목록({ id, name, parentId, sortOrder })을 돌려준다.
 * 브레드크럼과 하위/형제 카테고리 필을 일관된 정렬 순서로 계산한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */

export type Category = {
  id: number;
  name: string;
  parentId: number | null;
  sortOrder: number | null;
};

function compareCategory(a: Category, b: Category): number {
  const sa = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
  const sb = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
  return sa - sb || a.id - b.id;
}

/**
 * 활성 카테고리 ID 까지의 상위 → 현재 브레드크럼 체인을 반환한다.
 * 순환 참조가 있어도 visited 집합으로 무한 루프를 막는다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function findCategoryBreadcrumb(categories: ReadonlyArray<Category>, activeId: string | null): Category[] {
  if (!activeId) return [];
  const byId = new Map(categories.map((c) => [String(c.id), c]));
  const chain: Category[] = [];
  const visited = new Set<string>();
  let current = byId.get(activeId);
  while (current && !visited.has(String(current.id))) {
    visited.add(String(current.id));
    chain.unshift(current);
    current = current.parentId == null ? undefined : byId.get(String(current.parentId));
  }
  return chain;
}

/**
 * 특정 상위 카테고리의 직속 하위 카테고리 목록을 정렬해 반환한다. `parentId === null` 이면 최상위.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function findChildCategories(categories: ReadonlyArray<Category>, parentId: number | null): Category[] {
  return categories.filter((c) => (c.parentId ?? null) === parentId).sort(compareCategory);
}

/**
 * 현재 목록 화면에서 보여줄 카테고리 필(2단계 탐색)을 고른다.
 * - 카테고리 미선택: 최상위 카테고리
 * - 하위 카테고리가 있는 카테고리 선택: 그 직속 하위 카테고리
 * - 하위 카테고리가 없는 말단 카테고리 선택: 같은 부모의 형제 카테고리(현재 항목 강조용)
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function getVisibleCategoryPills(categories: ReadonlyArray<Category>, activeId: string | null): Category[] {
  if (!activeId) return findChildCategories(categories, null);
  const current = categories.find((c) => String(c.id) === activeId);
  if (!current) return findChildCategories(categories, null);
  const children = findChildCategories(categories, current.id);
  if (children.length > 0) return children;
  if (current.parentId != null) return findChildCategories(categories, current.parentId);
  return findChildCategories(categories, null);
}
