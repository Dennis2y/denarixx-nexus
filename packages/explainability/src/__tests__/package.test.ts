import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "../index.js";

describe("@denarixx/explainability package boundary", () => {
  it("exposes a stable package identifier", () => {
    expect(PACKAGE_NAME).toBe("@denarixx/explainability");
  });
});
