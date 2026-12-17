import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "../src/db/schema";

describe("database schema", () => {
  it("exports model definitions", () => {
    expect(Object.keys(schema).length).toBeGreaterThan(0);
  });

  it("enforces unique lesson slugs", () => {
    const config = getTableConfig(schema.lessons);
    const slugIndex = config.indexes.find((index) => index.config.name === "lessons_slug_idx");

    expect(slugIndex).toBeDefined();
    expect(slugIndex?.config.unique).toBe(true);
    const columnNames = slugIndex?.config.columns.map((column) =>
      "name" in column ? column.name : undefined,
    );
    expect(columnNames).toEqual(["slug"]);
  });
});
