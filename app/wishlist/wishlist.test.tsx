import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import WishlistPage from "./page";
import GuestWishlistClient from "./GuestWishlistClient";

const cookieNames = new Set<string>();
vi.mock("next/headers", () => ({ cookies: async () => ({ has: (name: string) => cookieNames.has(name) }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

const item = (productId: number, over = {}) => ({
  id: null, productId, productName: `상품 ${productId}`, price: 9000, listPrice: 10000, thumbnailUrl: null,
  stockQuantity: 3, available: true, ...over,
});
const calls: string[] = [];
let content: unknown[] = [];
let listStatus = 200;
let writeResponse = () => new Response(null);

beforeEach(() => {
  cookieNames.clear();
  calls.length = 0;
  content = [];
  listStatus = 200;
  writeResponse = () => new Response(null);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    if (method !== "GET") return writeResponse();
    return new Response(JSON.stringify({ content }), { status: listStatus });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("비회원 찜 목록 (gateway#479)", () => {
  it.each(["LOGIN_SESSION", "ACCESS_TOKEN"])("%s 쿠키가 있으면 마이페이지 찜 목록으로 보낸다", async (name) => {
    cookieNames.add(name);
    await expect(WishlistPage()).rejects.toThrow("redirect:https://customer.posselect.com/mypage#wishlist");
  });

  it("비회원이면 찜한 상품을 보여 주고, 살 수 없는 상품은 품절로 표시한다", async () => {
    content = [item(2), item(1, { available: false, listPrice: null })];
    render(await WishlistPage());
    expect(await screen.findByText("상품 2")).toBeInTheDocument();
    expect(screen.getByText("10%")).toBeInTheDocument();
    expect(screen.getAllByText("품절")).toHaveLength(1);
    expect(calls).toEqual(["GET /api/wishlists?page=0&size=100"]);
  });

  it("하트로 해제해도 카드가 남아 같은 하트로 되돌릴 수 있다", async () => {
    content = [item(1)];
    render(<GuestWishlistClient />);
    fireEvent.click(await screen.findByLabelText("찜 해제"));
    fireEvent.click(await screen.findByLabelText("찜하기"));
    await screen.findByLabelText("찜 해제");
    expect(calls.slice(1)).toEqual(["DELETE /api/wishlists/1", "POST /api/wishlists?productId=1"]);
  });

  it("저장에 실패하면 하트를 되돌리고 알린다", async () => {
    content = [item(1)];
    writeResponse = () => new Response(null, { status: 500 });
    render(<GuestWishlistClient />);
    fireEvent.click(await screen.findByLabelText("찜 해제"));
    expect(await screen.findByRole("alert")).toHaveTextContent("찜 상태를 변경하지 못했습니다.");
    expect(screen.getByLabelText("찜 해제")).toBeInTheDocument();
  });

  it("비어 있음과 불러오기 실패를 구분한다", async () => {
    listStatus = 503;
    render(<GuestWishlistClient />);
    expect(await screen.findByText("찜 목록을 불러오지 못했습니다.")).toBeInTheDocument();
    listStatus = 200;
    fireEvent.click(screen.getByText("다시 시도"));
    await waitFor(() => expect(screen.getByText("찜한 상품이 없습니다.")).toBeInTheDocument());
  });
});
