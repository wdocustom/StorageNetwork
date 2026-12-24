import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectQuery, keyRecords, readSettings, safeUrl, servicesFor, settingsUrl } from "./domain-connect";
import { acceptedService, connectSettings, signedConnectUrl } from "./server/domain-connect";

const main = { host: "www.sampletotes.com", zone: "sampletotes.com", target: "sample-totes.storage-network.app" };
const settings = {
  providerName: "Virtucon",
  providerDisplayName: "Virtucon Domains",
  urlSyncUX: "https://connect.virtucon.example",
  urlAPI: "https://api.virtucon.example/",
  urlControlPanel: "https://panel.virtucon.example/?domain=%domain%",
};

describe("reading what a company says", () => {
  it("only takes plain https addresses", () => {
    for (const u of ["http://a.example", "https://127.0.0.1/x", "https://localhost/", "https://u:p@a.example", "https://a.example:8443", "javascript:alert(1)", 5]) expect(safeUrl(u)).toBeNull();
    expect(settingsUrl('"api.domainconnect.virtucon.example"', "sampletotes.com")).toBe("https://api.domainconnect.virtucon.example/v2/sampletotes.com/settings");
    expect(settingsUrl("virtucon.example/dc/", "sampletotes.com")).toBe("https://virtucon.example/dc/v2/sampletotes.com/settings");
  });
  it("fills in the domain's own settings page", () => {
    expect(readSettings(settings, "sampletotes.com")).toMatchObject({ name: "Virtucon Domains", panel: "https://panel.virtucon.example/?domain=sampletotes.com" });
    expect(readSettings({ ...settings, urlSyncUX: undefined }, "sampletotes.com")?.signIn).toBeNull();
    expect(readSettings({}, "sampletotes.com")).toBeNull();
  });
});

describe("the sign-in link", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pub = publicKey.export({ type: "spki", format: "der" }).toString("base64");
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const accepts = (...ok: string[]) =>
    vi.stubGlobal("fetch", async (u: string) => (u.endsWith("/settings") ? new Response(JSON.stringify(settings)) : new Response(null, { status: ok.some((s) => u.endsWith(`/${s}`)) ? 200 : 404 })));

  it("asks for the right addresses", () => {
    expect(servicesFor(main)).toEqual(["booking-site-main", "booking-site"]);
    expect(servicesFor({ host: "book.sampletotes.com", zone: "sampletotes.com" })).toEqual(["booking-site"]);
    expect(connectQuery(main, "booking-site-main", "https://x.example/?a=1&b=2")).toBe("domain=sampletotes.com&site=sample-totes&redirect_uri=https%3A%2F%2Fx.example%2F%3Fa%3D1%26b%3D2");
    expect(connectQuery(main, "booking-site", "https://x.example")).toContain("&host=www&site=sample-totes&");
  });

  it("is signed over exactly what the company reads, and checks out with the published key", async () => {
    vi.stubEnv("DOMAIN_CONNECT_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"));
    accepts("booking-site");
    const s = (await connectSettings("sampletotes.com", ["api.virtucon.example"]))!;
    const service = (await acceptedService(s, main))!;
    expect(service).toBe("booking-site");
    const url = signedConnectUrl(s, service, main, "https://storage-network.app/rentals/dashboard?tab=settings&connected=domain")!;
    expect(url.startsWith("https://connect.virtucon.example/v2/domainTemplates/providers/storage-network.app/services/booking-site/apply?domain=")).toBe(true);
    const [signed, rest] = url.split("?").slice(1).join("?").split("&key=_dck1&sig=");
    const key = createPublicKey({ key: Buffer.from(keyRecords(pub).map((r) => r.split(",d=")[1]).join(""), "base64"), format: "der", type: "spki" });
    expect(verify("RSA-SHA256", Buffer.from(signed), key, Buffer.from(decodeURIComponent(rest), "base64"))).toBe(true);
    expect(verify("RSA-SHA256", Buffer.from(signed.replace("sample-totes", "other-totes")), key, Buffer.from(decodeURIComponent(rest), "base64"))).toBe(false);
  });

  it("isn't offered until the company accepts us and the key is set", async () => {
    accepts();
    const s = (await connectSettings("sampletotes.com", ["api.virtucon.example"]))!;
    vi.stubEnv("DOMAIN_CONNECT_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    expect(await acceptedService(s, main)).toBeNull();
    accepts("booking-site", "booking-site-main");
    expect(await acceptedService(s, main)).toBe("booking-site-main");
    vi.stubEnv("DOMAIN_CONNECT_PRIVATE_KEY", "");
    expect(await acceptedService(s, main)).toBeNull();
  });
});

describe("the public key records", () => {
  it("splits it into numbered parts", () => {
    expect(keyRecords("a".repeat(250))).toEqual([`p=1,a=RS256,d=${"a".repeat(200)}`, `p=2,a=RS256,d=${"a".repeat(50)}`]);
  });
});
