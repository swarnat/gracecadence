// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { chosenFiles, selectAll } from "./dom";

function eventOn(target: EventTarget) {
  const event = new Event("change");
  target.dispatchEvent(event);
  return event;
}

describe("dom helpers", () => {
  it("reads chosen files only from file inputs", () => {
    const input = document.createElement("input");
    input.type = "file";
    expect(chosenFiles(eventOn(input))).toEqual([]);
    expect(chosenFiles(eventOn(document.createElement("div")))).toEqual([]);
  });

  it("selects the text of inputs and text areas", () => {
    const input = document.createElement("input");
    input.value = "https://example.org/feed.ics";
    document.body.append(input);
    selectAll(eventOn(input));
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
    expect(() => {
      selectAll(eventOn(document.createElement("div")));
    }).not.toThrow();
  });
});
