import { describe, expect, it } from "vitest";
import { findCategoryBreadcrumb, getVisibleCategoryPills, type Category } from "./categories";

const categories: Category[] = [
  { id: 2, name: "POS", parentId: null, sortOrder: 2 },
  { id: 1, name: "주방", parentId: null, sortOrder: 1 },
  { id: 11, name: "프린터", parentId: 2, sortOrder: 1 },
  { id: 12, name: "카드단말기", parentId: 2, sortOrder: 2 },
];

describe("categories helpers (product.front#116)", () => {
  it("브레드크럼은 상위 → 현재 순서로 반환한다", () => {
    expect(findCategoryBreadcrumb(categories, null)).toEqual([]);
    expect(findCategoryBreadcrumb(categories, "11").map((c) => c.name)).toEqual(["POS", "프린터"]);
  });

  it("순환 참조가 있어도 무한 루프에 빠지지 않는다", () => {
    const cyclic: Category[] = [
      { id: 1, name: "A", parentId: 2, sortOrder: 1 },
      { id: 2, name: "B", parentId: 1, sortOrder: 2 },
    ];
    expect(findCategoryBreadcrumb(cyclic, "1").map((c) => c.id)).toEqual([2, 1]);
  });

  it("미선택은 최상위, 상위 선택은 하위, 말단 선택은 형제 카테고리 필을 반환한다", () => {
    expect(getVisibleCategoryPills(categories, null).map((c) => c.id)).toEqual([1, 2]);
    expect(getVisibleCategoryPills(categories, "2").map((c) => c.id)).toEqual([11, 12]);
    expect(getVisibleCategoryPills(categories, "11").map((c) => c.id)).toEqual([11, 12]);
    expect(getVisibleCategoryPills(categories, "1").map((c) => c.id)).toEqual([1, 2]);
  });
});
