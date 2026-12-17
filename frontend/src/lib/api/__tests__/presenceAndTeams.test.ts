import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchDatasetPresence,
  fetchTeamPresence,
  leaveDatasetPresence,
  leaveDatasetPresenceBeacon,
  upsertDatasetPresence,
} from "../presence";
import {
  addTeamMember,
  createTeam,
  deleteTeam,
  fetchTeamDetail,
  fetchTeams,
  removeTeamMember,
  transferTeamOwnership,
  updateTeam,
  updateTeamMember,
} from "../teams";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("presence API client", () => {
  it("calls dataset and team presence CRUD endpoints", async () => {
    const spy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    globalThis.fetch = spy as unknown as typeof fetch;

    await fetchDatasetPresence("ds/1");
    await upsertDatasetPresence("ds/1", { episode_id: "ep-1" });
    await leaveDatasetPresence("ds/1");
    await fetchTeamPresence("team/1");

    const calls = spy.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls[0][0]).toMatch(/\/api\/datasets\/ds%2F1\/presence$/);
    expect(calls[1][0]).toMatch(/\/api\/datasets\/ds%2F1\/presence$/);
    expect(calls[1][1].method).toBe("PUT");
    expect(JSON.parse(String(calls[1][1].body))).toEqual({ episode_id: "ep-1" });
    expect(calls[2][0]).toMatch(/\/api\/datasets\/ds%2F1\/presence$/);
    expect(calls[2][1].method).toBe("DELETE");
    expect(calls[3][0]).toMatch(/\/api\/teams\/team%2F1\/presence$/);
  });

  it("uses sendBeacon when available and falls back to keepalive fetch otherwise", () => {
    vi.stubGlobal("window", {});
    const sendBeacon = vi.fn((_url: string | URL, _data?: BodyInit | null) => true);
    vi.stubGlobal("navigator", { sendBeacon });
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    leaveDatasetPresenceBeacon("ds/1");
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(String(sendBeacon.mock.calls[0][0])).toMatch(/\/api\/datasets\/ds%2F1\/presence\/leave/);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Fallback to keepalive fetch when sendBeacon returns false
    sendBeacon.mockReturnValue(false);
    leaveDatasetPresenceBeacon("ds/1");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [fallbackUrl, fallbackInit] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(fallbackUrl).toMatch(/\/api\/datasets\/ds%2F1\/presence\/leave/);
    expect(fallbackInit.method).toBe("POST");
    expect(fallbackInit.keepalive).toBe(true);
  });
});

describe("teams API client", () => {
  it("calls team and member management endpoints with expected payloads", async () => {
    const spy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    globalThis.fetch = spy as unknown as typeof fetch;

    await fetchTeams();
    await createTeam("Robotics Lab");
    await fetchTeamDetail("team/1");
    await updateTeam("team/1", "Renamed Lab");
    await deleteTeam("team/1");
    await addTeamMember("team/1", {
      username: "alice",
      role: "editor",
      custom_permissions: { can_export: true },
    });
    await updateTeamMember("team/1", "user/2", {
      role: "viewer",
      custom_permissions: null,
    });
    await removeTeamMember("team/1", "user/2");
    await transferTeamOwnership("team/1", "user/2");

    const calls = spy.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls[0][0]).toMatch(/\/api\/teams$/);
    expect(calls[1][1].method).toBe("POST");
    expect(JSON.parse(String(calls[1][1].body))).toEqual({ name: "Robotics Lab" });
    expect(calls[2][0]).toMatch(/\/api\/teams\/team%2F1$/);
    expect(calls[3][1].method).toBe("PATCH");
    expect(JSON.parse(String(calls[3][1].body))).toEqual({ name: "Renamed Lab" });
    expect(calls[4][1].method).toBe("DELETE");
    expect(calls[5][0]).toMatch(/\/api\/teams\/team%2F1\/members$/);
    expect(JSON.parse(String(calls[5][1].body))).toEqual({
      username: "alice",
      role: "editor",
      custom_permissions: { can_export: true },
    });
    expect(calls[6][0]).toMatch(/\/api\/teams\/team%2F1\/members\/user%2F2$/);
    expect(calls[6][1].method).toBe("PATCH");
    expect(calls[7][0]).toMatch(/\/api\/teams\/team%2F1\/members\/user%2F2$/);
    expect(calls[7][1].method).toBe("DELETE");
    expect(calls[8][0]).toMatch(/\/api\/teams\/team%2F1\/transfer-ownership$/);
    expect(JSON.parse(String(calls[8][1].body))).toEqual({ target_user_id: "user/2" });
  });
});
