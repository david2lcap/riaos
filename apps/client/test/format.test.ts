import { describe, expect, it } from "vitest";
import { formatDate, formatMoney, formatPhone, formatSSN, formatTaxId, parseMoney, toIsoDate, fromIsoDate } from "../src/lib/format";
import { tokenFromPath } from "../src/lib/api";

describe("input masks", () => {
  it("formats SSNs progressively and caps at 9 digits", () => {
    expect(formatSSN("1")).toBe("1");
    expect(formatSSN("1234")).toBe("123-4");
    expect(formatSSN("123456789000")).toBe("123-45-6789");
    expect(formatSSN("123-45-6789")).toBe("123-45-6789");
  });
  it("formats phones, dropping a leading country code", () => {
    expect(formatPhone("3125550142")).toBe("(312) 555-0142");
    expect(formatPhone("+1 312 555 0142")).toBe("(312) 555-0142");
    expect(formatPhone("312")).toBe("(312");
    expect(formatPhone("")).toBe("");
  });
  it("formats EINs", () => expect(formatTaxId("123456789")).toBe("12-3456789"));
  it("formats money with commas and strips leading zeros", () => {
    expect(formatMoney("0012500000")).toBe("12,500,000");
    expect(parseMoney("1,250")).toBe(1250);
    expect(parseMoney("")).toBeUndefined();
  });
});

describe("dates", () => {
  it("masks and converts real dates only", () => {
    expect(formatDate("04121968")).toBe("04/12/1968");
    expect(toIsoDate("04/12/1968")).toBe("1968-04-12");
    expect(toIsoDate("02/30/2020")).toBeUndefined();
    expect(toIsoDate("02/29/2024")).toBe("2024-02-29");
    expect(toIsoDate("13/01/2020")).toBeUndefined();
    expect(toIsoDate("04/12/19")).toBeUndefined();
    expect(fromIsoDate("1968-04-12")).toBe("04/12/1968");
  });
});

describe("tokenFromPath", () => {
  it("extracts the invite token", () => {
    const t = "a".repeat(43);
    expect(tokenFromPath(`/onboard/${t}`)).toBe(t);
    expect(tokenFromPath(`/onboard/${t}/`)).toBe(t);
    expect(tokenFromPath("/onboard/short")).toBeUndefined();
    expect(tokenFromPath("/other")).toBeUndefined();
  });
});
