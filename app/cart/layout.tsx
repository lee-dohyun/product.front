import type { Metadata } from "next";

// page.tsx 가 client 컴포넌트라 제목을 여기서 준다(product.front#109).
export const metadata: Metadata = { title: "장바구니 | PosSelect" };

export default function CartLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
