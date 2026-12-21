/**
 * Tests for the guest link rules: when the link is on, which key opens it,
 * how long a guest session lasts, what a guest may request and which
 * workspace a guest session opens in.
 *
 * @see {@link file://./guest-access.server.ts}
 */

import { describe, expect, it } from "vitest";
import {
  GUEST_SESSION_HOURS,
  guestKeyMatches,
  guestRequestRule,
  isGuestAccessCurrent,
  newGuestAccess,
  pickGuestWorkspaceId,
  readGuestAccessConfig,
} from "./guest-access.server";

const KEY = "a-long-random-guest-key-for-tests-0123456789";
const EMAIL = "crew@example.com";

describe("readGuestAccessConfig", () => {
  it("is on when both the key and the email are set", () => {
    expect(
      readGuestAccessConfig({
        GUEST_ACCESS_KEY: ` ${KEY} `,
        GUEST_ACCESS_EMAIL: " Crew@Example.com ",
      })
    ).toEqual({ key: KEY, email: EMAIL });
  });

  it("is off when either setting is missing", () => {
    expect(readGuestAccessConfig({ GUEST_ACCESS_KEY: KEY })).toBeNull();
    expect(readGuestAccessConfig({ GUEST_ACCESS_EMAIL: EMAIL })).toBeNull();
  });

  it("is off when the key is too short to be safe", () => {
    expect(
      readGuestAccessConfig({
        GUEST_ACCESS_KEY: "short",
        GUEST_ACCESS_EMAIL: EMAIL,
      })
    ).toBeNull();
  });
});

describe("guestKeyMatches", () => {
  const config = { key: KEY, email: EMAIL };

  it("accepts the configured key only", () => {
    expect(guestKeyMatches(config, KEY)).toBe(true);
    expect(guestKeyMatches(config, `${KEY}x`)).toBe(false);
    expect(guestKeyMatches(config, "")).toBe(false);
  });
});

describe("isGuestAccessCurrent", () => {
  const config = { key: KEY, email: EMAIL };
  const now = Date.UTC(2026, 11, 21, 9, 0);
  const access = newGuestAccess(config, now);

  it("lasts the session length and no longer", () => {
    const end = now + GUEST_SESSION_HOURS * 60 * 60 * 1000;
    expect(isGuestAccessCurrent(access, config, end - 1)).toBe(true);
    expect(isGuestAccessCurrent(access, config, end)).toBe(false);
  });

  it("ends when the key changes", () => {
    expect(
      isGuestAccessCurrent(access, { key: `${KEY}-new`, email: EMAIL }, now)
    ).toBe(false);
  });

  it("ends when the link is switched off", () => {
    expect(isGuestAccessCurrent(access, null, now)).toBe(false);
  });

  it("does not keep the key itself in the session", () => {
    expect(access.key).not.toContain(KEY);
  });
});

describe("guestRequestRule", () => {
  it("lets a guest look things up", () => {
    expect(guestRequestRule("GET", "/assets")).toBe("allow");
    expect(guestRequestRule("GET", "/assets/abc/overview")).toBe("allow");
    expect(guestRequestRule("GET", "/kits/abc")).toBe("allow");
    expect(guestRequestRule("GET", "/api/model-filters")).toBe("allow");
  });

  it("refuses every change except signing out", () => {
    expect(guestRequestRule("POST", "/assets/abc/overview")).toBe("read-only");
    expect(guestRequestRule("PUT", "/api/user/prefs")).toBe("read-only");
    expect(guestRequestRule("DELETE", "/assets")).toBe("read-only");
    expect(guestRequestRule("POST", "/logout")).toBe("allow");
  });

  it("sends a guest away from account, workspace and booking pages", () => {
    for (const path of [
      "/home",
      "/account-details/general",
      "/settings/team",
      "/bookings",
      "/bookings/abc",
      "/calendar",
      "/reports",
      "/audits",
      "/reminders",
    ]) {
      expect(guestRequestRule("GET", path)).toBe("redirect");
    }
  });

  it("sends a guest away from bookings reached through an asset or kit", () => {
    for (const path of [
      "/assets/abc/bookings",
      "/assets/abc/overview/add-to-existing-booking",
      "/kits/abc/bookings",
      "/kits/abc/assets/create-new-booking",
      "/api/bookings.get-all",
    ]) {
      expect(guestRequestRule("GET", path)).toBe("redirect");
    }
  });

  it("lets a guest look through assets and kits", () => {
    for (const path of [
      "/assets",
      "/assets/abc/overview",
      "/kits",
      "/kits/abc/assets",
      "/kits/abc/overview",
      "/scanner",
    ]) {
      expect(guestRequestRule("GET", path)).toBe("allow");
    }
  });

  it("matches whole path segments, not prefixes of other names", () => {
    expect(guestRequestRule("GET", "/homeward")).toBe("allow");
  });
});

describe("pickGuestWorkspaceId", () => {
  const personal = { id: "personal", type: "PERSONAL" as const };
  const team = { id: "team", type: "TEAM" as const };
  const otherTeam = { id: "other-team", type: "TEAM" as const };

  it("opens a team workspace, never the guest account's personal one", () => {
    expect(pickGuestWorkspaceId([personal, team], null)).toBe("team");
    expect(pickGuestWorkspaceId([personal, team], "personal")).toBe("team");
  });

  it("keeps the last chosen team workspace when the account has several", () => {
    expect(pickGuestWorkspaceId([team, otherTeam], "other-team")).toBe(
      "other-team"
    );
  });

  it("finds no workspace when the account has joined no team", () => {
    expect(pickGuestWorkspaceId([personal], "personal")).toBeNull();
  });
});
