import { describe, expect, it } from "vitest";
import { SITE_HOST_HEADER, fromBookingSite, helperMessage, hostnameState, hostsFor, isPlatformHost, providerFromNs, readDomain, recordName, toBookingSite, wantsRoot } from "./site-domain";

describe("reading what an owner types", () => {
  it("takes a domain however it's pasted", () => {
    for (const s of ["sampletotes.com", " SampleTotes.com ", "https://sampletotes.com/book?x=1", "http://sampletotes.com:80/"]) expect(readDomain(s)).toBe("sampletotes.com");
    expect(readDomain("www.sampletotes.com")).toBe("www.sampletotes.com");
  });
  it("refuses what isn't one, and ours", () => {
    for (const s of ["", "sampletotes", "me@sampletotes.com", "sample totes.com", "127.0.0.1", "localhost", "storage-network.app", "acme.storage-network.app", "x.workers.dev", "-a.com", `${"a".repeat(63)}.com`]) expect(readDomain(s)).toBeNull();
  });
});

describe("whose address it is", () => {
  it("keeps our own hosts on the platform", () => {
    for (const h of ["storage-network.app", "www.storage-network.app", "acme.storage-network.app", "x.workers.dev", "localhost:3000", "127.0.0.1"]) expect(isPlatformHost(h)).toBe(true);
    for (const h of ["sampletotes.com", "www.sampletotes.com", "notstorage-network.app", "storage-network.app.evil.com"]) expect(isPlatformHost(h)).toBe(false);
  });
  it("serves the bare domain from the www one, not the other way around", () => {
    expect(hostsFor("sampletotes.com")).toEqual(["sampletotes.com", "www.sampletotes.com"]);
    expect(hostsFor("www.sampletotes.com")).toEqual(["www.sampletotes.com"]);
  });
});

describe("a visit to their domain", () => {
  const post = (origin: string) => new Request("https://www.sampletotes.com/booking/1?a=b", { method: "POST", body: "hi", headers: { origin, "next-action": "x", [SITE_HOST_HEADER]: "spoofed.com" } });
  it("reaches the app as their storage-network.app address", async () => {
    const r = toBookingSite(post("https://www.sampletotes.com"), "sample-totes");
    expect(r.url).toBe("https://sample-totes.storage-network.app/booking/1?a=b");
    expect(r.headers.get("origin")).toBe("https://sample-totes.storage-network.app");
    expect(r.headers.get(SITE_HOST_HEADER)).toBe("www.sampletotes.com");
    expect(r.method).toBe("POST");
    expect(await r.text()).toBe("hi");
  });
  it("leaves another site's Origin alone, so the app refuses it", () => {
    for (const o of ["https://evil.com", "https://www.sampletotes.com.evil.com"]) expect(toBookingSite(post(o), "sample-totes").headers.get("origin")).toBe(o);
  });
  it("keeps redirects inside the site on their domain, and only those", () => {
    const go = (to: string) => fromBookingSite(new Response(null, { status: 307, headers: { location: to } }), "sample-totes", "sampletotes.com").headers.get("location");
    expect(go("https://sample-totes.storage-network.app/agreement")).toBe("https://sampletotes.com/agreement");
    expect(go("https://sample-totes.storage-network.app")).toBe("https://sampletotes.com/");
    expect(go("https://checkout.stripe.com/x")).toBe("https://checkout.stripe.com/x");
    expect(go("https://sample-totes.storage-network.app.evil.com/")).toBe("https://sample-totes.storage-network.app.evil.com/");
  });
});

describe("the steps", () => {
  it("names the company from its name servers", () => {
    expect(providerFromNs(["ns07.domaincontrol.com."])?.name).toBe("GoDaddy");
    expect(providerFromNs(["ada.ns.cloudflare.com"])?.name).toBe("Cloudflare");
    expect(providerFromNs(["ns1.notgodaddydomaincontrol.com"])).toBeNull();
    expect(providerFromNs([])).toBeNull();
  });
  it("names the record", () => {
    expect(recordName("www.sampletotes.com", "sampletotes.com")).toBe("www");
    expect(recordName("sampletotes.com", "sampletotes.com")).toBe("@");
    expect(wantsRoot({ host: "book.sampletotes.com", zone: "sampletotes.com" })).toBe(false);
  });
  it("writes the message for their web person", () => {
    const d = { zone: "sampletotes.com", target: "sample-totes.storage-network.app" };
    const main = helperMessage({ ...d, host: "www.sampletotes.com", provider: "godaddy" });
    expect(main).toContain("Name: www");
    expect(main).toContain("Forward sampletotes.com to https://www.sampletotes.com");
    expect(main).toContain("MX");
    expect(helperMessage({ ...d, host: "book.sampletotes.com", provider: null })).not.toContain("Forward");
    expect(helperMessage({ ...d, host: "www.sampletotes.com", provider: "cloudflare" })).toContain("Name: @");
  });
});

describe("Cloudflare's answer", () => {
  it("is ready only with both the name and the certificate", () => {
    const h = (status: string, ssl: string, msg?: string) => hostnameState({ id: "1", hostname: "x", status, ssl: { status: ssl, validation_errors: msg ? [{ message: msg }] : [] } });
    expect(h("active", "active")).toBe("active");
    expect(h("active", "pending_validation")).toBe("waiting");
    expect(h("pending", "active")).toBe("waiting");
    expect(h("blocked", "initializing")).toBe("blocked");
    expect(h("active", "pending_validation", "caa_error: CAA records block issuance")).toBe("blocked");
    expect(hostnameState(null)).toBe("waiting");
  });
});
