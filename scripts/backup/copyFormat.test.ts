import { describe, expect, it } from "vite-plus/test";
import { collectionOf, documentLine, footerLine, headerLine, parseCopy } from "./copyFormat.ts";
import { PERSONAL } from "./testing.ts";

const TIME = "2026-12-29T10:00:00.123456Z";
const HEADER = { project: "demo-sportime", readTime: TIME, count: 3 };
const documentAt = (path: string) => ({
  path,
  // Every line break JavaScript knows, as only one of them ends a line of the copy.
  fields: { name: { stringValue: "Ana Secreta 💪🏽\n\r\u2028\u2029" } },
  createTime: TIME,
  updateTime: TIME,
});
const DOCUMENTS = [
  documentAt("directory/ana@example.com"),
  documentAt("users/uid-of-ana/history/1"),
  documentAt("users/uid-of-ana/history/2"),
];
const LINES = [headerLine(HEADER), ...DOCUMENTS.map(documentLine), footerLine(3)];
const COPY = LINES.join("");

/** The message of the refusal, checked to say nothing of anyone. */
function refusal(text: string): string {
  try {
    parseCopy(text);
  } catch (error) {
    const message = (error as Error).message;
    for (const personal of PERSONAL) expect(message).not.toContain(personal);
    return message;
  }
  throw new Error("The copy was accepted");
}

describe("the format of a copy", () => {
  it("gives back what was written", () => {
    expect(LINES.every((line) => line.indexOf("\n") === line.length - 1)).toBe(true);
    expect(parseCopy(COPY)).toEqual({ ...HEADER, documents: DOCUMENTS });
  });

  it("is refused when cut at any line, from either end", () => {
    for (let kept = 0; kept < LINES.length; kept += 1) {
      refusal(LINES.slice(0, kept).join(""));
      refusal(LINES.slice(LINES.length - kept).join(""));
    }
  });

  it("is refused when cut in the middle of a line", () => {
    let end = 0;
    for (const line of LINES) {
      refusal(COPY.slice(0, end + Math.floor(line.length / 2)));
      end += line.length;
    }
  });

  it("is refused without one of its documents, with one twice, or with something after the end", () => {
    refusal([LINES[0], LINES[1], LINES[3], LINES[4]].join(""));
    refusal([LINES[0], LINES[1], LINES[1], LINES[3], LINES[4]].join(""));
    refusal([...LINES, LINES[1]].join(""));
    refusal(COPY + COPY);
  });

  it("is refused when a count was changed, in the header, the footer or both", () => {
    const header = headerLine({ ...HEADER, count: 2 });
    refusal([header, ...LINES.slice(1)].join(""));
    refusal([...LINES.slice(0, -1), footerLine(2)].join(""));
    refusal([header, ...LINES.slice(1, -1), footerLine(2)].join(""));
  });

  it("is refused when it is of another version, or is not a copy", () => {
    expect(refusal(COPY.replace('"version":1', '"version":2'))).toBe(
      "This copy has a format this version does not know.",
    );
    expect(refusal(COPY.replace("sportime-backup", "other"))).toBe("This is not a copy.");
    refusal("Ana Secreta");
    refusal("null\n");
    refusal("");
  });

  it("is refused when a document is not one", () => {
    for (const broken of [
      { ...DOCUMENTS[0], path: "users/uid-of-ana/history" },
      { ...DOCUMENTS[0], path: "users//history/1" },
      { ...DOCUMENTS[0], path: undefined },
      { ...DOCUMENTS[0], fields: undefined },
      { ...DOCUMENTS[0], fields: [] },
      { ...DOCUMENTS[0], updateTime: 5 },
      null,
    ]) {
      const line = `${JSON.stringify(broken)}\n`;
      expect(refusal([LINES[0], line, LINES[2], LINES[3], LINES[4]].join(""))).toBe(
        "Line 2 of the copy is not a document.",
      );
    }
  });
});

it("a collection is named without the ids of the documents above it", () => {
  expect(collectionOf("directory/ana@example.com")).toBe("directory");
  expect(collectionOf("users/uid-of-ana/history/1")).toBe("users/*/history");
});
