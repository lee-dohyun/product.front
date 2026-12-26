import type { ReactNode } from "react";

/** 실제 판매가 아니라는 안내(gateway#447). 상품 상세와 장바구니가 함께 쓴다. */
export default function DemoNotice({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <p
      role="note"
      className="blueprint p-3 mb-4 text-sm font-medium"
      style={{ background: "var(--color-surface)", borderLeft: "4px solid var(--color-warning)" }}
    >
      {children}
    </p>
  );
}
