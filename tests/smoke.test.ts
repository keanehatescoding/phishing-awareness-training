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

  it("ties every send's campaign and employee to the same company", () => {
    const config = getTableConfig(schema.sends);
    const fks = config.foreignKeys.map((fk) => {
      const ref = fk.reference();
      return {
        name: fk.getName(),
        columns: ref.columns.map((column) => column.name),
        foreignTable: getTableConfig(ref.foreignTable).name,
        foreignColumns: ref.foreignColumns.map((column) => column.name),
      };
    });

    expect(fks).toEqual(
      expect.arrayContaining([
        {
          name: "sends_campaign_company_fk",
          columns: ["campaign_id", "company_id"],
          foreignTable: "campaigns",
          foreignColumns: ["id", "company_id"],
        },
        {
          name: "sends_employee_company_fk",
          columns: ["employee_id", "company_id"],
          foreignTable: "employees",
          foreignColumns: ["id", "company_id"],
        },
      ]),
    );
    // A single-column key on either side would let a send pair a campaign
    // with an employee from another company.
    expect(fks.filter((fk) => fk.columns.length === 1)).toEqual([]);
    expect(config.columns.find((column) => column.name === "company_id")?.notNull).toBe(true);
  });
});
