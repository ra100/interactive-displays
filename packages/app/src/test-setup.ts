import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
  // Tests that run in Node have no page.
  if (typeof window !== "undefined") localStorage.clear();
});
