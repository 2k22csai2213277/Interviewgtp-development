import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const runner = (
  await build({ entryPoints: ["src/lib/practiceRunner.ts"], bundle: true, write: false, format: "esm" })
).outputFiles[0].contents;
const policy = readFileSync("public/_headers", "utf8").match(/Content-Security-Policy: (.+)/)[1];
const allowed = new Set(readdirSync("public/sandbox").map((file) => "/sandbox/" + file));
let quickjsRequests = 0;
const server = createServer((req, res) => {
  const path = req.url.split("?")[0];
  res.setHeader("Content-Security-Policy", policy);
  res.setHeader(
    "Content-Type",
    path === "/" ? "text/html" : path.endsWith(".js") ? "text/javascript" : "application/octet-stream"
  );
  if (path === "/") return res.end("<!doctype html><title>Practice runner</title>");
  if (path === "/runner.js") return res.end(runner);
  if (!allowed.has(path)) return res.writeHead(404).end();
  if (path === "/sandbox/quickjs.wasm") quickjsRequests++;
  res.setHeader("Cache-Control", "max-age=0");
  res.end(readFileSync("public" + path));
});
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:" + server.address().port + "/");
  const run = (language, code, stdin = "", cancel = false) =>
    page.evaluate(
      async (args) => {
        const { runPracticeCode } = await import("/runner.js");
        const controller = new AbortController();
        const result = runPracticeCode(args.language, args.code, args.stdin, controller.signal);
        if (args.cancel) controller.abort();
        return result;
      },
      { language, code, stdin, cancel }
    );
  const cases = [
    [
      "javascript",
      "console.log(4+2,readline(),typeof window,typeof fetch);",
      "ok",
      "6 ok undefined undefined"
    ],
    ["typescript", "const x:number=9;console.log(x);", "", "9"],
    ["python", "from typing import List\nprint(input(),2+5)", "hello", "hello 7"],
    ["sql", "SELECT 2+2;", "", "4"],
    ["c", '#include <stdio.h>\nint main(){int x;scanf("%d",&x);printf("%d",x*2);}', "5", "10"],
    [
      "cpp",
      "#include <iostream>\n#include <vector>\nusing namespace std; int main(){int x;cin>>x; vector<int> v{x,2};cout<<v[0]+v[1]<<endl;}",
      "9",
      "11"
    ]
  ];
  for (const [language, source, stdin, expected] of cases) {
    const result = await run(language, source, stdin);
    assert.equal(result.exitCode, 0, result.stderr);
    assert.equal(result.stdout.trim(), expected);
    console.log(language, "passed", result.durationMs + "ms");
  }
  const isolated = await run(
    "javascript",
    "console.log(typeof document,typeof localStorage,typeof process,typeof postMessage,typeof WebSocket)"
  );
  assert.equal(isolated.stdout.trim(), "undefined undefined undefined undefined undefined");
  assert.notEqual((await run("python", 'open("out","w")')).exitCode, 0);
  assert.match((await run("sql", "select bad_column;")).stderr, /no such column/);
  assert.notEqual((await run("c", "int main(){bad}")).exitCode, 0);
  const large = await run("javascript", 'console.log("x".repeat(30000))');
  assert.equal(large.stdout.length, 16384);
  assert.match(large.stderr, /Output limit/);
  await assert.rejects(run("python", "x".repeat(32001)), /Maximum/);
  await assert.rejects(run("javascript", "while(true){}", "", true), /cancel|load the local runtime|abort/i);
  assert.equal((await run("javascript", "while(true){}")).timedOut, true);
  assert.equal(await page.locator("iframe").count(), 0);
  assert.equal((await run("javascript", "console.log(7)")).stdout.trim(), "7");
  assert.equal(quickjsRequests, 1, "Browser should reuse QuickJS across runs");
  console.log("Isolation, errors, cancellation and resource limits passed");
} finally {
  server.close();
  await browser.close();
}
