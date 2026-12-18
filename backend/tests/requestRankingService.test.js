
import { describe, it, expect } from "vitest";
import rankingService from "../src/services/requestRankingService.js";

const { rankRequests } = rankingService;

describe("Request Ranking Engine", () => {
  const requests = [
    {
      requestId: "REQ-003",
      urgency: "HIGH",
      daysOfCover: 2,
      unmetRequirementPercentage: 80,
      submittedAt: "2026-12-17T10:00:00Z",
    },
    {
      requestId: "REQ-002",
      urgency: "CRITICAL",
      daysOfCover: 0.5,
      unmetRequirementPercentage: 70,
      submittedAt: "2026-12-17T11:00:00Z",
    },
    {
      requestId: "REQ-001",
      urgency: "CRITICAL",
      daysOfCover: 0.5,
      unmetRequirementPercentage: 90,
      submittedAt: "2026-12-17T12:00:00Z",
    },
  ];

  it("ranks critical requests before high requests", () => {
    const result = rankRequests(requests);

    expect(result[0].urgency).toBe("CRITICAL");
    expect(result[2].urgency).toBe("HIGH");
  });

  it("prioritizes higher unmet requirements", () => {
    const result = rankRequests(requests);

    expect(result[0].requestId).toBe("REQ-001");
  });

  it("does not modify the original array", () => {
    const original = [...requests];

    rankRequests(requests);

    expect(requests).toEqual(original);
  });
});
