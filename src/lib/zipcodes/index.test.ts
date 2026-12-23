import original from "zipcodes";
import zipcodes from "@/lib/zipcodes";

// The packed data answers exactly as the zipcodes package does.
const keys = Object.keys(original.codes);
const sample = (step: number) => keys.filter((_, i) => i % step === 0);

describe("zipcodes (packed)", () => {
  it("has every code, in the same order, with the same details", () => {
    expect([...zipcodes.all()]).toEqual(Object.values(original.codes));
  });

  it("looks every code up", () => {
    const wrong = keys.filter((k) => JSON.stringify(zipcodes.lookup(k)) !== JSON.stringify(original.lookup(k)));
    expect(wrong).toEqual([]);
  });

  it("treats odd input the same way", () => {
    const odd = ["", " ", "0", "123", "00000", "99999", "681020", "68102-1234", " 68102", "abcde", "t0a", "T0A 1B2", "T0A1B2", "M5V3L9", "Z9Z", "T0", "constructor", "1e4", "+1234"];
    for (const z of odd) expect([z, zipcodes.lookup(z)]).toEqual([z, original.lookup(z)]);
    for (const z of [null, undefined, 68102, 501]) {
      expect(zipcodes.lookup(z as unknown as string)).toEqual(original.lookup(z as unknown as string));
    }
  });

  it("measures the same distances", () => {
    // Includes the few codes with no coordinates
    const blank = keys.filter((k) => original.codes[k].latitude === null || original.codes[k].longitude === null);
    expect(blank.length).toBeGreaterThan(0);
    const zips = [...sample(97), ...blank];
    for (const from of ["68102", "10001", "99950", "00501", "M5V", ...blank]) {
      expect(zips.map((z) => zipcodes.distance(from, z))).toEqual(zips.map((z) => original.distance(from, z)));
    }
    expect(zipcodes.distance("68102", "00000")).toBeNull();
  });

  it("finds the same codes within a radius, in the same order", () => {
    for (const [zip, miles] of [["68102", 15], ["48201", 25], ["99501", 85], ["96813", 50], ["M5V", 30], ["10001", 0], ["33101", 250], ["nope", 10]] as const) {
      expect(zipcodes.radius(zip, miles).map(String)).toEqual(original.radius(zip, miles).map(String));
    }
  });

  it("finds the same codes by city", () => {
    const pairs = [...sample(211).map((k) => [original.codes[k].city, original.codes[k].state] as const), ["omaha", "ne"], ["Omaha", "ZZ"], ["Nowhere", "TX"], ["Toronto", "ON"]] as const;
    for (const [city, state] of pairs) expect(zipcodes.lookupByName(city, state)).toEqual(original.lookupByName(city, state));
  });
});
