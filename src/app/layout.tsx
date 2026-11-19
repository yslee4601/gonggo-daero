import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "공고대로",
  description:
    "채용공고 문장을 공식 자료와 대조해 확인된 사실과 물어볼 질문을 한 장으로 나눠 주는 서비스",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
