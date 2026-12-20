import type { PoolClient } from "pg";
import { pool } from "@/db";

// The platform's health check (`.railway/railway.ts` -> healthcheck) calls this.
// It asks Postgres as well, so a bad or unreachable DATABASE_URL fails the
// deploy rather than going live and then 500ing on every request.
export const dynamic = "force-dynamic";

const DEADLINE_MS = 5_000;

// statement_timeout bounds server-side execution, but the client can still
// wait forever for response packets. Bound each await independently.
function withDeadline<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("health probe timed out")), DEADLINE_MS);
  });
  // Prevent an unhandled rejection if the original promise settles after the
  // deadline wins the race (e.g. a stalled query later errors on disconnect).
  void promise.catch(() => {});
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

// pool.connect() is an await like the queries below, so it needs the same
// deadline: a pool that cannot hand out a client (exhausted, or a database
// that accepts TCP but stalls) must fail the probe with a 503, not hang it.
// This does not rely on the pool's connectionTimeoutMillis being configured
// to the same value, or at all.
async function connectWithDeadline(): Promise<PoolClient> {
  let abandoned = false;
  const connecting = pool.connect();
  // If the deadline wins, the pool may still hand us a client afterwards.
  // Nobody would release that checked-out slot, so destroy it on arrival;
  // a connect that succeeds in time is handed to the caller untouched.
  connecting.then(
    (lateClient) => {
      if (abandoned) lateClient.release(true);
    },
    () => {},
  );
  try {
    return await withDeadline(connecting);
  } catch (err) {
    abandoned = true;
    throw err;
  }
}

export async function GET() {
  let client: PoolClient | undefined;
  let healthy = false;
  try {
    client = await connectWithDeadline();
    // connectionTimeoutMillis covers connection setup; the statement timeout
    // covers execution on this checked-out session. SET LOCAL is scoped to the
    // transaction, so it is reset on COMMIT and cannot leak into later requests
    // that reuse this connection.
    await withDeadline(client.query("BEGIN"));
    await withDeadline(client.query("SET LOCAL statement_timeout = 5000"));
    await withDeadline(client.query("select 1"));
    await withDeadline(client.query("COMMIT"));
    healthy = true;
    return Response.json({ ok: true });
  } catch (err) {
    // Log the cause but keep the response minimal: the platform only needs to
    // know whether the database answered.
    console.error("Health check failed: the database didn't answer", err);
    return Response.json({ ok: false }, { status: 503 });
  } finally {
    if (client) {
      // A timed-out query may still be in flight on the server. Discard that
      // client; a healthy one is clean (the transaction reset the timeout) and
      // goes back to the pool for reuse.
      if (healthy) {
        client.release();
      } else {
        client.release(true);
      }
    }
  }
}
