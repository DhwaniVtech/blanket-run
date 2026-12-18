
import { describe, it, expect } from "vitest";
import allocationService from "../src/services/allocationService.js";

const { calculateAllocation } = allocationService;

describe("calculateAllocation", () => {
  it("allocates the full requirement when stock is sufficient", () => {
    expect(calculateAllocation(100, 65)).toEqual({
      allocatedQuantity: 65,
      remainingInventory: 35,
      remainingRequirement: 0,
    });
  });

  it("partially allocates when stock is insufficient", () => {
    expect(calculateAllocation(30, 50)).toEqual({
      allocatedQuantity: 30,
      remainingInventory: 0,
      remainingRequirement: 20,
    });
  });

  it("allocates nothing when inventory is zero", () => {
    expect(calculateAllocation(0, 50)).toEqual({
      allocatedQuantity: 0,
      remainingInventory: 0,
      remainingRequirement: 50,
    });
  });

  it("allocates nothing when requirement is zero", () => {
    expect(calculateAllocation(50, 0)).toEqual({
      allocatedQuantity: 0,
      remainingInventory: 50,
      remainingRequirement: 0,
    });
  });

  it("rejects negative quantities", () => {
    expect(() => calculateAllocation(-5, 10)).toThrow();
  });

  it("rejects decimal quantities", () => {
    expect(() => calculateAllocation(10.5, 5)).toThrow();
  });
});
