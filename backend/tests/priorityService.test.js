
import { describe, it, expect } from "vitest";
import priorityService from "../src/services/priorityService.js";

const {
  calculateDaysOfCover,
  calculateUrgency,
  calculateShelterPriority,
} = priorityService;

describe("Shelter Priority Engine", () => {
  it("calculates days of cover correctly", () => {
    expect(calculateDaysOfCover(10, 20)).toBe(0.5);
  });

  it("identifies critical shelters", () => {
    expect(calculateUrgency(0.5)).toBe("CRITICAL");
  });

  it("identifies high urgency shelters", () => {
    expect(calculateUrgency(2.5)).toBe("HIGH");
  });

  it("identifies medium urgency shelters", () => {
    expect(calculateUrgency(5)).toBe("MEDIUM");
  });

  it("identifies normal urgency shelters", () => {
    expect(calculateUrgency(10)).toBe("NORMAL");
  });

  it("calculates complete shelter priority", () => {
    expect(calculateShelterPriority(10, 20)).toEqual({
      daysOfCover: 0.5,
      urgency: "CRITICAL",
    });
  });

  it("rejects invalid consumption", () => {
    expect(() => calculateDaysOfCover(10, 0)).toThrow();
  });
});
