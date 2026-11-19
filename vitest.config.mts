import { defineConfig } from "vitest/config";

export default defineConfig({
  // tsconfig.json의 "@/*" 경로 별칭을 테스트에서도 그대로 쓴다.
  resolve: { tsconfigPaths: true },
});
