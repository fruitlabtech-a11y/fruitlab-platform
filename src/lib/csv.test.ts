import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

const line = (...cells: Parameters<typeof toCsv>[0][number]) => toCsv([cells]).slice(1, -2);

describe("toCsv", () => {
  it("starts with the mark Excel needs and ends every row", () => {
    expect(toCsv([["Name", "Left"], ["Demo Asha", 3]])).toBe("\uFEFFName,Left\r\nDemo Asha,3\r\n");
  });

  it("keeps commas, quotes and line breaks inside one cell", () => {
    expect(line('1, "Test" Street', "a\nb", null, "అశ")).toBe('"1, ""Test"" Street","a\nb",,అశ');
  });

  it.each(["=1+1", "+91", "-2", "@SUM(A1)", " =1+1", "\t=1"])("makes %j harmless", (text) => {
    expect(line(text).replace(/^"/, "").startsWith("'")).toBe(true);
  });

  it("leaves real numbers alone, also below zero", () => {
    expect(line(-2, 0, 3816)).toBe("-2,0,3816");
  });
});
