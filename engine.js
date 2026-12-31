"use strict";
// Parse quoted fields without guessing the delimiter or dropping malformed rows.
function readCSV(text, required) {
  const rows = [];
  let row = [],
    field = "",
    quoted = false,
    closed = false;
  const endField = () => {
    row.push(field);
    field = "";
    closed = false;
  };
  const endRow = () => {
    endField();
    if (row.length > 1 || row[0].trim()) rows.push(row);
    row = [];
  };
  text = text.replace(/^\uFEFF/, "");
  if (text.length > 12000000)
    throw Error("Split the input into files below 12 million characters.");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c != '"') field += c;
      else if (text[i + 1] == '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === ",") endField();
    else if (c === "\n" || c === "\r") {
      endRow();
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else if (closed)
      throw Error(
        "Unexpected character after a closing quote at record " +
          (rows.length + 1),
      );
    else if (c === '"') {
      if (field) throw Error("Unexpected quote at record " + (rows.length + 1));
      quoted = true;
    } else field += c;
  }
  if (quoted) throw Error("Unclosed CSV quote");
  endRow();
  const headers = (rows.shift() || []).map((x) => x.trim().toLowerCase());
  if (!rows.length)
    throw Error("Include the header and at least one data row.");
  if (new Set(headers).size !== headers.length || headers.includes(""))
    throw Error("Use unique, nonempty headers.");
  for (const h of required)
    if (!headers.includes(h)) throw Error("Missing column " + h);
  return rows.map((values, i) => {
    if (values.length !== headers.length)
      throw Error("Wrong column count at record " + (i + 2));
    return Object.fromEntries(headers.map((h, j) => [h, values[j].trim()]));
  });
}
function csv(rows) {
  const quote = (v) => {
    let s = String(v ?? "");
    if (typeof v === "string" && /^[\s\x00-\x1f]*[=+@\-＝＋＠－]/u.test(s))
      s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  const keys = Object.keys(rows[0]);
  return (
    [keys, ...rows.map((r) => keys.map((k) => r[k]))]
      .map((line) => line.map(quote).join(","))
      .join("\r\n") + "\r\n"
  );
}
function run(text, settings = {}) {
  const opts = Object.fromEntries(
    Object.entries(info.options).map(([key, [, defaultValue]]) => [
      key,
      settings[key] ?? defaultValue,
    ]),
  );
  for (const key of Object.keys(settings))
    if (!Object.hasOwn(info.options, key)) throw Error("Unknown option " + key);
  const rows = readCSV(text, info.columns);
  const results = analyze(rows, opts);
  if (!results.length) throw Error("No reportable records.");
  return results;
}
const info = {
  slug: "address-sift",
  name: "Address Sift",
  description:
    "Screen an email list for format errors, duplicates, role accounts and likely typos. Optionally check mail routing with DNS.",
  options: {},
  example:
    "email\nalex@example.org\nalex@EXAMPLE.ORG\nsupport@example.org\nmia@gmial.com\nno..dots@example.org\n",
  columns: ["email"],
  guide:
    "Syntax and DNS cannot confirm a mailbox exists or accepts mail. DNS is optional and available only from the command line.",
};
function analyze(rows) {
  const seen = new Map();
  const typos = new Map([
    ["gmial.com", "gmail.com"],
    ["gamil.com", "gmail.com"],
    ["gmal.com", "gmail.com"],
    ["gmail.con", "gmail.com"],
    ["yaho.com", "yahoo.com"],
    ["hotmial.com", "hotmail.com"],
    ["outlok.com", "outlook.com"],
  ]);
  return rows.map(({ email }, i) => {
    const [local, domain = "", extra] = email.split("@");
    const host = domain.toLowerCase();
    const key = local + "@" + host;
    let duplicate;
    const suggestion = typos.get(host) || "";
    const role =
      /^(admin|abuse|postmaster|support|info|sales|contact|help|office)(\+.*)?$/i.test(
        local,
      );
    let decision = "syntax_ok";
    if (/[^\x20-\x7e]|["[\]]/.test(email)) decision = "manual_review";
    else if (
      extra !== undefined ||
      local.length > 64 ||
      !local ||
      email.length > 254 ||
      !host.includes(".") ||
      !host
        .split(".")
        .every((s) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s)) ||
      /^\d+$/.test(host.split(".").at(-1)) ||
      local
        .split(".")
        .some((s) => !s || /[^a-zA-Z0-9!#$%&'*+\/=?^_\x60{|}~-]/.test(s))
    )
      decision = "invalid_format";
    else {
      duplicate = seen.get(key);
      if (duplicate) decision = "duplicate";
      else {
        seen.set(key, i + 2);
        if (suggestion) decision = "check_spelling";
        else if (role) decision = "role_address";
      }
    }
    return {
      record: i + 2,
      email,
      decision,
      domain: host,
      suggested_domain: suggestion,
      first_record: duplicate || "",
      dns: "unchecked",
    };
  });
}

if (typeof module !== "undefined") module.exports = { run, info, csv, readCSV };
