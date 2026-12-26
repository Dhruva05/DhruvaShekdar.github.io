import { beforeEach, describe, expect, it } from "vitest";
import { bronzeAudio } from "./bronze-audio";

describe("bronzeAudio", () => {
  beforeEach(() => {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it("defaults to muted state without user unmuting", () => {
    expect(bronzeAudio.muted).toBe(true);
  });

  it("toggles mute state", () => {
    bronzeAudio.setMuted(true);
    expect(bronzeAudio.muted).toBe(true);

    const toggled = bronzeAudio.toggleMuted();
    expect(toggled).toBe(false);
    expect(bronzeAudio.muted).toBe(false);

    bronzeAudio.setMuted(true);
    expect(bronzeAudio.muted).toBe(true);
  });

  it("safely handles sound calls when muted without throwing", () => {
    bronzeAudio.setMuted(true);
    expect(() => bronzeAudio.playBronzeGong()).not.toThrow();
    expect(() => bronzeAudio.playOrbitShimmer()).not.toThrow();
  });
});
