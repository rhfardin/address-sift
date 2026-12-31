const test = require("node:test"),
  assert = require("node:assert/strict");
const { run, info, csv, readCSV } = require("./engine.js");
const eq = assert.deepEqual;
const data = (s, opts) => run(info.columns.join(",") + "\n" + s, opts);
const check = (s, opts) => data(s, opts).map((r) => r.decision);
const bad = (s) => assert.throws(() => data(s));
test("documented decisions", () =>
  eq(
    run(info.example).map((r) => r.decision),
    [
      "syntax_ok",
      "duplicate",
      "role_address",
      "check_spelling",
      "invalid_format",
    ],
  ));
test("quoted CSV and BOM", () =>
  eq(readCSV('\ufeffx,y\r\n"a,b","c""d"', ["x"]), [{ x: "a,b", y: 'c"d' }]));
test("avoid spreadsheet formulas", () =>
  eq(csv([{ a: "=1+1" }]).includes("'=1+1"), true));
test("reject truncated rows and malformed quotes", () => {
  for (const s of ["x,y\na", 'x\n"a', "x,X\na,b"])
    assert.throws(() => readCSV(s, []));
});
test("CLI JSON matches the browser engine", () =>
  eq(
    JSON.parse(
      require("node:child_process").execFileSync(process.execPath, [
        "cli.cjs",
        "example.csv",
        "--json",
      ]),
    ),
    run(info.example),
  ));
test("local part case and plus tags stay distinct", async () => {
  eq(check("X@a.org\nx@a.org\nx+shop@a.org"), [
    "syntax_ok",
    "syntax_ok",
    "syntax_ok",
  ]);
});
test("international and malformed hosts", async () => {
  eq(check("đ@a.org\nx@a-.org\na@b.c.d\na@127.0.0.1"), [
    "manual_review",
    "invalid_format",
    "syntax_ok",
    "invalid_format",
  ]);
});
test("null MX and conflicts", async () => {
  const { lookup } = require("./dns.cjs");
  for (const [mx, result] of [
    [[""], "null_mx"],
    [[".", "mx.example"], "conflicting_mx"],
    [["mail"], "mx_present"],
  ])
    eq(
      await lookup("example.org", {
        resolveMx: async () =>
          mx.map((exchange) => ({ exchange, priority: 0 })),
      }),
      result,
    );
});
test("DNS uncertainty", async () => {
  const { lookup } = require("./dns.cjs");
  for (const [code, out] of [
    ["ETIMEOUT", "retry_dns"],
    ["ENOTFOUND", "domain_missing"],
    ["ENODATA", "implicit_mx"],
  ])
    eq(
      await lookup("example.org", {
        resolveMx: async () => {
          throw { code };
        },
        resolve4: async () => [],
        resolve6: async () => ["::1"],
      }),
      out,
    );
});
test("no route and transient fallback", async () => {
  const { lookup } = require("./dns.cjs");
  for (const [code, out] of [
    ["ETIMEOUT", "retry_dns"],
    ["ENODATA", "no_route"],
  ])
    eq(
      await lookup("example.org", {
        resolveMx: async () => [],
        resolve4: async () => [],
        resolve6: async () => {
          throw { code };
        },
      }),
      out,
    );
});
test("one query per domain", async () => {
  let calls = [];
  await require("./dns.cjs").check(
    run("email\na@x.org\nb@X.org\nbad"),
    async (d) => calls.push(d),
  );
  eq(calls, ["x.org"]);
});
test("malformed rows never shadow valid addresses or inherit their route", async () => {
  const rows = data(
    "lee@example.org@extra\nlee@example.org\nlee@example.org@\nlee@EXAMPLE.ORG",
  );
  eq(
    rows.map((r) => [r.decision, r.first_record]),
    [
      ["invalid_format", ""],
      ["syntax_ok", ""],
      ["invalid_format", ""],
      ["duplicate", 3],
    ],
  );
  const checked = await require("./dns.cjs").check(
    rows,
    async () => "mx_present",
  );
  eq(
    checked.map((r) => r.dns),
    ["unchecked", "mx_present", "unchecked", "mx_present"],
  );
});
