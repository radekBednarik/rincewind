import { describe, expect, it } from "bun:test";
import { WMO_DESCRIPTIONS, wmoDescription } from "../../domain/weather.ts";

describe("wmoDescription", () => {
	it("returns the correct label for the lowest mapped code (0)", () => {
		expect(wmoDescription(0)).toBe("Clear sky");
	});

	it("returns the correct label for the highest mapped code (99)", () => {
		expect(wmoDescription(99)).toBe("Thunderstorm w/ heavy hail");
	});

	it("returns correct labels for a sample of mid-range codes", () => {
		expect(wmoDescription(3)).toBe("Overcast");
		expect(wmoDescription(61)).toBe("Slight rain");
		expect(wmoDescription(71)).toBe("Slight snowfall");
		expect(wmoDescription(95)).toBe("Thunderstorm");
	});

	it("falls back to 'Code N' for a code that is not in the map", () => {
		// These codes are intentionally absent from the WMO table used
		expect(wmoDescription(4)).toBe("Code 4");
		expect(wmoDescription(10)).toBe("Code 10");
		expect(wmoDescription(50)).toBe("Code 50");
	});

	it("falls back to 'Code N' for out-of-range codes", () => {
		expect(wmoDescription(100)).toBe("Code 100");
		expect(wmoDescription(-1)).toBe("Code -1");
		expect(wmoDescription(999)).toBe("Code 999");
	});

	it("every code in WMO_DESCRIPTIONS resolves without hitting the fallback", () => {
		for (const [code, label] of Object.entries(WMO_DESCRIPTIONS)) {
			expect(wmoDescription(Number(code))).toBe(label);
		}
	});
});
