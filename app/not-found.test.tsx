import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import NotFound from "./not-found";

describe("app/not-found.tsx", () => {
  afterEach(() => {
    cleanup();
  });

  it("404 안내 문구와 상품 목록·홈 링크를 보여준다", () => {
    render(<NotFound />);

    expect(screen.getByText("페이지를 찾을 수 없습니다")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "상품 목록으로" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "홈으로" })).toHaveAttribute(
      "href",
      "https://www.posselect.com",
    );
  });
});
