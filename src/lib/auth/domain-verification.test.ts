import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  domainCodesMatch,
  hashDomainCode,
  normalizeCompanyDomain,
  parseCompanyMail,
  provenWorkEmails,
  proofDestination,
  userHasProvenDomain,
} from "./domain-verification.ts";

describe("company domain proof", () => {
  it("takes the domain from any company email, because that is where the code is sent", () => {
    assert.equal(normalizeCompanyDomain(" @USDAPlus.com "), "usdaplus.com");
    assert.equal(normalizeCompanyDomain("gmail.com"), null);
    assert.equal(normalizeCompanyDomain("not a domain"), null);
    assert.deepEqual(parseCompanyMail(" James@USDAPlus.com "), {
      ok: true,
      domain: "usdaplus.com",
      mailbox: "james@usdaplus.com",
    });
    assert.deepEqual(parseCompanyMail("usdaplus.com"), {
      ok: true,
      domain: "usdaplus.com",
      mailbox: null,
    });
    assert.equal(parseCompanyMail("james@gmail.com").ok, false);
    assert.equal(
      proofDestination(
        { domain: "usdaplus.com", mailbox: null },
        "James@USDAPlus.com",
      ),
      "james@usdaplus.com",
    );
    assert.equal(
      proofDestination(
        { domain: "usdaplus.com", mailbox: null },
        "james@apritely.co",
      ),
      null,
    );
  });

  it("trusts an OAuth sign-in address and a confirmed code, not a password signup address", () => {
    const passwordUser = {
      email: "ada@usdaplus.com",
      passwordHash: "scrypt:x:y",
      verifiedEmails: ["ada@usdaplus.com", "ada@github-verified.com"],
      inboxVerifiedEmails: [] as string[],
    };
    assert.deepEqual(provenWorkEmails(passwordUser), [
      "ada@github-verified.com",
    ]);
    assert.equal(userHasProvenDomain(passwordUser, "usdaplus.com"), false);

    passwordUser.inboxVerifiedEmails = ["ada@usdaplus.com"];
    assert.equal(userHasProvenDomain(passwordUser, "usdaplus.com"), true);

    const oauthUser = {
      email: "ada@usdaplus.com",
      verifiedEmails: ["ada@usdaplus.com"],
    };
    assert.equal(userHasProvenDomain(oauthUser, "usdaplus.com"), true);
  });

  it("compares codes without accepting a different length", () => {
    const hash = hashDomainCode("ada@usdaplus.com", "123456");
    assert.equal(
      domainCodesMatch(hash, hashDomainCode("ada@usdaplus.com", "123456")),
      true,
    );
    assert.equal(
      domainCodesMatch(hash, hashDomainCode("ada@usdaplus.com", "000000")),
      false,
    );
    assert.equal(domainCodesMatch(hash, "short"), false);
  });
});
