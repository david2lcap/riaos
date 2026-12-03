/**
 * Creates a demo onboarding case (made-up household) on a running API and prints the client link.
 *   pnpm build && pnpm dev     # in one terminal
 *   pnpm demo                  # in another
 */
const API = process.env.API_URL ?? "http://localhost:4000";
const advisor = { "x-riaos-user": "demo-advisor" };

async function call<T = { id: string; people: { id: string }[]; accounts: { id: string }[] }>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}/api/onboarding${path}`, {
    method,
    headers: body === undefined ? advisor : { ...advisor, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

const c = await call("POST", "/cases", { householdName: "Rivera Household" });
const base = `/cases/${c.id}`;
const maria = (await call("POST", `${base}/people`, { firstName: "Maria", lastName: "Rivera", email: "maria@example.com" })).people.at(-1)!;
const sam = (await call("POST", `${base}/people`, { firstName: "Sam", lastName: "Rivera", email: "sam@example.com" })).people.at(-1)!;
await call("POST", `${base}/accounts`, { type: "joint", nickname: "Joint brokerage", ownerIds: [maria.id, sam.id] });
await call("POST", `${base}/accounts`, { type: "roth-ira", nickname: "Maria's Roth IRA", ownerIds: [maria.id] });
const invite = await call<{ token: string; url?: string; expiresAt: string }>("POST", `${base}/invite`);

console.log(`\nDemo case created: ${c.id}`);
console.log(`Client link (expires ${invite.expiresAt}):\n\n  ${invite.url ?? `${API}/onboard/${invite.token}`}\n`);
console.log(`Advisor view:  curl -H 'x-riaos-user: demo-advisor' ${API}/api/onboarding${base}`);
export {};
