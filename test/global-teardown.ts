export default async function teardown() {
  await (globalThis as any).__PG__?.stop();
}
