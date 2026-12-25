import { expect, test } from "bun:test";
import { parseCodexAppEntries } from "./sources/codex-app.ts";
import { postHeader, TWEET_VERSION_KEY } from "./sources/types.ts";

function app(time: string, title = "Project links", body = "Added project links.") {
  const [entry] = parseCodexAppEntries(
    '<li id="codex-2026-09-15-app" data-codex-topics="codex-app">' +
    time + `<h3>${title}</h3><article><p>${body}</p></article></li>`,
  );
  return entry!;
}

test("App announcements use the published calendar day, not raw time markup or a UTC conversion", () => {
  const entry = app('<time datetime="2026-09-16T00:30:00+08:00"><span>9 月 16 日</span></time>');
  expect(entry.displayVersion).toBe("2026-09-16");
  expect(postHeader(entry).match(TWEET_VERSION_KEY)?.[2]).toBe("2026-09-16");
  expect(entry.version).toBe("codex-2026-09-15-app");
});

test("a visible ISO day survives nested formatting when datetime is absent", () => {
  expect(app("<time> <strong>2026-09-16</strong> </time>").displayVersion).toBe("2026-09-16");
});

test("localized text and times inside the article cannot replace the announcement date", () => {
  expect(app("<time>September 15</time>").displayVersion).toBe("2026-09-15");
  expect(app("", "Project links", "Available <time>2026-10-01</time>.").displayVersion)
    .toBe("2026-09-15");
});

test("a numbered App build still takes precedence over its publication day", () => {
  expect(app("<time>2026-09-16</time>", "Codex app 26.911").displayVersion).toBe("26.911");
});

test("only the real time element and datetime attribute supply the day", () => {
  const time = '<time-zone>UTC</time-zone><time title="A > B; datetime=2026-08-02 " ' +
    'data-datetime="2026-08-03" datetime="2026-09-18">Today</time>';
  expect(app(time).displayVersion).toBe("2026-09-18");
  expect(app("<time> 2026-09-19 </time>").displayVersion).toBe("2026-09-19");
});

test("quoted article marker cannot cut the announcement header short", () => {
  expect(app('<div title="<article>">Decor</div><time datetime="2026-09-18">Today</time>').displayVersion)
    .toBe("2026-09-18");
});

test("quoted time element cannot replace the actual announcement time", () => {
  expect(app('<div title="<time datetime=\'2026-08-02\'>Fake</time>">Decor</div>' +
    '<time datetime="2026-09-18">Today</time>').displayVersion).toBe("2026-09-18");
});

test("quoted time close cannot truncate a visible ISO day", () => {
  expect(app('<time><span title="example </time>">2026-09-18</span></time>').displayVersion)
    .toBe("2026-09-18");
});

test("only quoted time elements fall back to the slug day", () => {
  expect(app('<div title="<time>2026-08-02</time>">Decor</div>').displayVersion)
    .toBe("2026-09-15");
});
