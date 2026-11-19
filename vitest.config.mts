import { defineConfig } from "vitest/config";

export default defineConfig({
  // tsconfig.json의 "@/*" 경로 별칭을 테스트에서도 그대로 쓴다.
  resolve: { tsconfigPaths: true },
  test: {
    // 아직 테스트가 한 건도 없어서 켜 둔다. 첫 테스트가 들어오면 지운다.
    passWithNoTests: true,
  },
});
