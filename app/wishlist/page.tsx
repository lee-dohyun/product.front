import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { MEMBER_WISHLIST_URL } from "@/lib/wishlist";
import GuestWishlistClient from "./GuestWishlistClient";

export const metadata: Metadata = {
  title: "찜 목록 | PosSelect",
  robots: { index: false },
};

/**
 * 비회원 찜 목록. 회원이면 마이페이지의 찜 목록으로 보낸다 — 어디서든 이 주소로 연결하면 되고,
 * 여기서 로그인하고 돌아온 사람도 계정으로 합쳐진 목록에 도착한다.
 *
 * 쿠키는 있는지만 본다. 값 검증은 게이트웨이와 백엔드 몫이다.
 *
 * @author leedohyun
 * @since 2026-12-27
 * @see {@link https://github.com/lee-dohyun/gateway/issues/479}
 */
export default async function WishlistPage() {
  const jar = await cookies();
  if (jar.has("LOGIN_SESSION") || jar.has("ACCESS_TOKEN")) redirect(MEMBER_WISHLIST_URL);
  return <GuestWishlistClient />;
}
