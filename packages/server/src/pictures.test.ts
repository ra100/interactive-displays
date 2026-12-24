import { describe, expect, it } from "vitest";
import { viewportOf } from "./pictures.ts";

describe("viewportOf", () => {
  it("keeps the display's shape with the longer side the same", () => {
    expect(viewportOf("16:9")).toEqual({ width: 1536, height: 864 });
    expect(viewportOf("9:16")).toEqual({ width: 864, height: 1536 });
    expect(viewportOf("4:3")).toEqual({ width: 1536, height: 1152 });
  });
});
