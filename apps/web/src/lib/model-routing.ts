export function getRentFinderCopyModel() {
  return process.env.RENT_FINDER_COPY_MODEL?.trim() || 'sml/auto';
}

export function getLeaseExtractionModel() {
  return process.env.LEASE_EXTRACTION_MODEL?.trim() || 'sml/auto';
}

export function getLeaseVisionModel() {
  return process.env.LEASE_VISION_MODEL?.trim() || getLeaseExtractionModel();
}
