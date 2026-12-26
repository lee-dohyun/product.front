import type { Metadata } from "next";

// page.tsx 가 client 컴포넌트라 제목을 여기서 준다(product.front#115).
export const metadata: Metadata = { title: "비회원 주문 조회 | PosSelect" };

/** 조회 전·불러오는 중·결과의 높이가 달라도 푸터가 첫 화면 안에서 밀리지 않게 자리를 잡아 둔다. */
export default function GuestOrderLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <main style={{ minHeight: "100vh" }}>{children}</main>;
}
