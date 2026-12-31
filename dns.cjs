const { Resolver } = require("node:dns").promises;
const resolver = new Resolver({ timeout: 2500, tries: 2 });
async function lookup(host, dns = resolver) {
  let records;
  try {
    records = await dns.resolveMx(host + ".");
  } catch (e) {
    if (e.code === "ENOTFOUND") return "domain_missing";
    if (e.code !== "ENODATA") return "retry_dns";
    records = [];
  }
  if (records.length) {
    const empty = records.filter((r) => !r.exchange || r.exchange === ".");
    if (!empty.length) return "mx_present";
    return records.length === 1 && empty[0].priority === 0
      ? "null_mx"
      : "conflicting_mx";
  }
  const addresses = await Promise.allSettled([
    dns.resolve4(host + "."),
    dns.resolve6(host + "."),
  ]);
  if (addresses.some((r) => r.value?.length)) return "implicit_mx";
  if (
    addresses.some(
      (r) =>
        r.status === "rejected" &&
        !["ENODATA", "ENOTFOUND"].includes(r.reason.code),
    )
  )
    return "retry_dns";
  return "no_route";
}
async function check(rows, resolve = lookup) {
  const eligible = (row) =>
    !["invalid_format", "manual_review"].includes(row.decision);
  const domains = new Map();
  for (const row of rows) if (eligible(row)) domains.set(row.domain, null);
  const queue = domains.keys();
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (const host of queue) domains.set(host, await resolve(host));
    }),
  );
  return rows.map((r) =>
    eligible(r) ? { ...r, dns: domains.get(r.domain) || r.dns } : r,
  );
}
module.exports = { lookup, check };
