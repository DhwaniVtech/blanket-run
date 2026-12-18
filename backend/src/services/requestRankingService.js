
const URGENCY_RANK = {
  CRITICAL: 1,
  HIGH: 2,
  MEDIUM: 3,
  NORMAL: 4,
};

function rankRequests(requests) {
  return [...requests].sort((a, b) => {
    // 1. Urgency
    const urgencyDifference =
      URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];

    if (urgencyDifference !== 0) return urgencyDifference;

    // 2. Fewer days of cover first
    if (a.daysOfCover !== b.daysOfCover) {
      return a.daysOfCover - b.daysOfCover;
    }

    // 3. Higher unmet requirement percentage first
    if (
      a.unmetRequirementPercentage !==
      b.unmetRequirementPercentage
    ) {
      return (
        b.unmetRequirementPercentage -
        a.unmetRequirementPercentage
      );
    }

    // 4. Older request first
    const waitingDifference =
      new Date(a.submittedAt) - new Date(b.submittedAt);

    if (waitingDifference !== 0) return waitingDifference;

    // 5. Stable final tie-breaker
    return a.requestId.localeCompare(b.requestId);
  });
}

module.exports = { rankRequests };
