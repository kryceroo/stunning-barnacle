import postgres from "postgres";

/** 테스트가 만든 e2e- 접두사 데이터만 삭제한다. @seed.local 데이터는 건드리지 않는다. */
export default async function globalTeardown() {
  const url = process.env.DATABASE_URL ?? "postgres://forecast:forecast@localhost:5432/forecast";
  const sql = postgres(url, { max: 1 });
  try {
    // forecasts, sessions 등은 users/questions 삭제 시 cascade
    await sql`delete from questions where title like 'e2e-%'`;
    await sql`delete from email_outbox where to_email like 'e2e-%@e2e.local'`;
    await sql`delete from users where email like 'e2e-%@e2e.local' and email not like '%@seed.local'`;
  } finally {
    await sql.end();
  }
}
