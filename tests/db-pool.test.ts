import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

const { pools } = vi.hoisted(() => ({ pools: [] as EventEmitter[] }));

vi.mock("pg", async () => {
  const { EventEmitter } = await import("node:events");
  class Pool extends EventEmitter {
    constructor() {
      super();
      pools.push(this);
    }
  }
  return { Pool };
});

vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: () => ({}) }));

describe("database pool", () => {
  it("handles idle client errors instead of crashing the process", async () => {
    delete (globalThis as { pool?: unknown }).pool;
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    await import("../src/db/index");

    const pool = pools[0];
    expect(pool).toBeDefined();
    expect(() => pool!.emit("error", new Error("idle client died"))).not.toThrow();
    expect(errorLog).toHaveBeenCalled();
    errorLog.mockRestore();
  });
});
