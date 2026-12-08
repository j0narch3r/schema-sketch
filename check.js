// Run with: node check.js
// Checks the DBML parser on good and bad input, and that the app script has no syntax error.
const assert = require("assert");
const h = require("fs").readFileSync(__dirname + "/index.html", "utf8");
const g = id => h.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'))[1];
new Function(g("app")); // syntax check only
const { parse, SAMPLE, readImport } = new Function(g("parser") + ";return {parse,SAMPLE,readImport}")();

// Import: an export file keeps valid positions and drops bad ones; plain text is DBML; other JSON is refused.
assert.deepStrictEqual(
  readImport('{"name":" Shop ","dbml":"Table a { id int }","pos":{"a":{"x":1,"y":2},"b":{"x":"1","y":2},"__proto__":{"x":1,"y":1}}}', "f.json"),
  { name: "Shop", dbml: "Table a { id int }", pos: { a: { x: 1, y: 2 } } });
assert.deepStrictEqual(readImport("Table a { id int }", "shop.dbml"), { name: "shop", dbml: "Table a { id int }", pos: {} });
assert.strictEqual(readImport('{"rows":[1,2]}', "data.json"), null);
assert.strictEqual(readImport("[]", "data.json"), null);

const m = parse(SAMPLE);
assert.strictEqual(m.tables.length, 5);
assert.strictEqual(m.refs.length, 3);

const x = parse(`Project p { note: 'x' }
Table "public"."U s" as U [headercolor: #3498db] {
  id int[] [pk, default: -1.5, note: 'a, b']
  note text
  indexes { (id, note) [unique] }
  Note: 'hi'
}
Table o { uid decimal(10,2) }
Ref fk { o.uid <> U.id }`);
assert.deepStrictEqual(x.tables.map(t => t.key), ["U s", "o"]);
assert.deepStrictEqual(x.tables[0].cols, [{ name: "id", type: "int[]", pk: true }, { name: "note", type: "text", pk: false }]);
assert.strictEqual(x.tables[1].cols[0].type, "decimal(10,2)");
assert.deepStrictEqual(x.refs, [{ a: { t: "o", c: 0 }, b: { t: "U s", c: 0 }, op: "<>" }]);

// Samples: the bundle that index.html loads matches the .json files, and every sample parses.
const fs = require("fs"), dir = __dirname + "/sample_schemas/";
require("child_process").execFileSync(process.execPath, [dir + "build.js", "--check"], { stdio: "inherit" });
for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".json"))) {
  const d = readImport(fs.readFileSync(dir + f, "utf8"), f);
  assert.ok(d && parse(d.dbml).tables.length > 0, f);
}

const lineOf =s => { try { parse(s); } catch (e) { return e.line; } };
assert.strictEqual(lineOf("Table a {\n id\n}"), 2);
assert.strictEqual(lineOf("Table a { id int }\nRef: a.id > b.id"), 2);
assert.strictEqual(lineOf("Tabel a {}"), 1);
console.log("ok");
