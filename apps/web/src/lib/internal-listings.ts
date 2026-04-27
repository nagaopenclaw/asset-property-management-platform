export function getListingsIndexPath() {
  return '/listings';
}

export function getListingDetailPath(campaignId: string) {
  return `/listings/${campaignId}`;
}

export function isWebsiteListingChannel(channelCode?: string | null) {
  return channelCode === 'website_listing';
}
