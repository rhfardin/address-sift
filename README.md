# Address Sift

Screen an email list for format errors, duplicates, role accounts and likely typos. Optionally check mail routing with DNS.

**[Download the offline app](https://github.com/rhfardin/address-sift/releases/latest/download/address-sift.html)** · [Sample CSV](example.csv) · [Other email tools](https://github.com/rhfardin/open-source-projects)

Open the downloaded HTML file in a modern desktop browser and select **Load example**. You can also clone the repository and open `index.html` alongside its scripts. No account, server or package installation required.

## Try the example

```csv
email
alex@example.org
alex@EXAMPLE.ORG
support@example.org
mia@gmial.com
no..dots@example.org
```

The first result is **syntax_ok**. Syntax and DNS cannot confirm a mailbox exists or accepts mail. DNS is optional and available only from the command line.

## Read the report

Use `node cli.cjs contacts.csv --dns --json` for DNS checks. This sends absolute domain names to your configured resolver, never local parts. Six workers share one lookup per distinct domain per run. The tool never connects to an SMTP server.

- Check **both** decision and dns. A syntax_ok row can still have a null_mx or no_route result. mx_present identifies an advertised exchanger. implicit_mx means address records exist without MX. Neither tests reachability. Recheck retry_dns and conflicting_mx before deciding. See [RFC 7505](https://www.rfc-editor.org/rfc/rfc7505#section-3) and [SMTP routing](https://www.rfc-editor.org/rfc/rfc5321#section-5.1).
- Designed for ordinary ASCII dot-atom addresses on public domains. Quoted, internationalized and literal forms go to manual review. Only domains are folded for duplicates. Plus tags stay intact. Role and typo hints use small built-in lists. Confirm suggestions with the subscriber before making changes.

## Automate a run

Use Node.js 22 or later. The command reads a UTF-8 CSV file or `-` for standard input. Results go to standard output. Invalid input exits with code 2. Review decisions are data and exit successfully.

```sh
node cli.cjs example.csv > report.csv
node cli.cjs --demo --json
node --test
```

Use comma-separated UTF-8 text with unique headers. Surround cells containing commas or line breaks with double quotes and double any quotes within them. Outer whitespace is trimmed. Browser imports are limited to 12 MB and preview 100 results. CSV downloads prefix formula-like text with an apostrophe. Use JSON for unescaped values.

Data stays in memory in the browser. Keep exports private. Work on copies and review decisions before changing a live campaign. This initial release has been tested with synthetic examples.

## Development

Edit `engine.js` for the shared calculation and `app.js` for the browser controls. Run `node build.cjs` to generate the standalone HTML. See [contribution guidelines](CONTRIBUTING.md). MIT licensed.
