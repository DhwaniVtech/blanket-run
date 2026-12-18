
function calculateAllocation(availableQuantity, outstandingQuantity) {
  if (
    !Number.isSafeInteger(availableQuantity) ||
    !Number.isSafeInteger(outstandingQuantity) ||
    availableQuantity < 0 ||
    outstandingQuantity < 0
  ) {
    throw new Error("Quantities must be non-negative safe integers");
  }

  const allocatedQuantity = Math.min(
    availableQuantity,
    outstandingQuantity
  );

  return {
    allocatedQuantity,
    remainingInventory: availableQuantity - allocatedQuantity,
    remainingRequirement: outstandingQuantity - allocatedQuantity,
  };
}

module.exports = { calculateAllocation };
