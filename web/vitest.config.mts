import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": import.meta.dirname,
      // next/font runs only inside Next's compiler; under Vitest a font is a stub with empty class names
      "next/font/google": `${import.meta.dirname}/tests/stubs/next-font-google.ts`,
    },
  },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
