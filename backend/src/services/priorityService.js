
const PRIORITY_THRESHOLDS = {
  CRITICAL: 1,
  HIGH: 3,
  MEDIUM: 7,
};

function calculateDaysOfCover(availableStock, dailyConsumption) {
  if (
    !Number.isFinite(availableStock) ||
    !Number.isFinite(dailyConsumption) ||
    availableStock < 0 ||
    dailyConsumption <= 0
  ) {
    throw new Error("Invalid stock or daily consumption");
  }

  return availableStock / dailyConsumption;
}

function calculateUrgency(daysOfCover) {
  if (!Number.isFinite(daysOfCover) || daysOfCover < 0) {
    throw new Error("Invalid days of cover");
  }

  if (daysOfCover <= PRIORITY_THRESHOLDS.CRITICAL) {
    return "CRITICAL";
  }

  if (daysOfCover <= PRIORITY_THRESHOLDS.HIGH) {
    return "HIGH";
  }

  if (daysOfCover <= PRIORITY_THRESHOLDS.MEDIUM) {
    return "MEDIUM";
  }

  return "NORMAL";
}

function calculateShelterPriority(availableStock, dailyConsumption) {
  const daysOfCover = calculateDaysOfCover(
    availableStock,
    dailyConsumption
  );

  const urgency = calculateUrgency(daysOfCover);

  return {
    daysOfCover: Number(daysOfCover.toFixed(2)),
    urgency,
  };
}

module.exports = {
  calculateDaysOfCover,
  calculateUrgency,
  calculateShelterPriority,
};
