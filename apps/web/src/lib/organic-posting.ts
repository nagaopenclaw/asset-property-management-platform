export type OrganicPostingChannel = {
  label: string;
  type: 'property_portal' | 'website' | 'marketplace' | 'community';
  postingMode: 'manual' | 'assisted' | 'automated';
  automationLevel: 'manual' | 'browser_assisted' | 'internal_automated';
  platformUrl: string;
  evidence: string;
  postingMechanism: string;
  requiredFields: string[];
  checklist: string[];
  operatorNotes: string;
};

export const ORGANIC_POSTING_CHANNELS: Record<string, OrganicPostingChannel> = {
  facebook_marketplace: {
    label: 'Facebook Marketplace',
    type: 'marketplace',
    postingMode: 'assisted',
    automationLevel: 'browser_assisted',
    platformUrl: 'https://www.facebook.com/marketplace/create/item',
    evidence: 'Useful organic marketplace surface for local rental demand without paid ads.',
    postingMechanism: 'Open Marketplace create flow, paste prepared short copy, attach photos, set price and location, then publish under the operator account.',
    requiredFields: ['thai title', 'short caption', 'price', 'location summary', 'photos', 'contact method'],
    checklist: ['Use short Thai-first headline', 'Confirm price and district', 'Upload at least 3 photos', 'Add direct contact CTA', 'Save posted URL back into campaign'],
    operatorNotes: 'Good first-stop organic distribution for condos, houses, and townhouse rentals.',
  },
  facebook_groups: {
    label: 'Facebook Groups',
    type: 'community',
    postingMode: 'assisted',
    automationLevel: 'browser_assisted',
    platformUrl: 'https://www.facebook.com/groups/feed/',
    evidence: 'Relevant rental groups can produce organic leads when posts match the group rules and area.',
    postingMechanism: 'Use the prepared group-friendly copy, open the target group, paste the caption, attach media, and post manually or semi-assisted.',
    requiredFields: ['thai body', 'price', 'area/location summary', 'photos', 'contact method'],
    checklist: ['Check group rules before posting', 'Use district + landmark wording', 'Keep copy concise', 'Mention lease term and deposit terms', 'Save group post URL'],
    operatorNotes: 'Best handled as operator-assisted posting because moderation and anti-spam rules vary by group.',
  },
  line_openchat: {
    label: 'LINE / LINE OpenChat',
    type: 'community',
    postingMode: 'assisted',
    automationLevel: 'manual',
    platformUrl: 'https://line.me/',
    evidence: 'LINE-based communities are practical organic distribution channels in Thailand for fast local reach.',
    postingMechanism: 'Use a compact Thai summary, one or two best photos, and a direct response CTA for OpenChat or owner-managed LINE communities.',
    requiredFields: ['LINE-friendly short version', 'price', 'location summary', 'contact method'],
    checklist: ['Use the compact LINE variant', 'Keep the first line scannable', 'Attach only the best photos', 'Add direct contact CTA', 'Log inquiry back into campaign leads'],
    operatorNotes: 'Designed for fast operator-assisted sharing rather than fully automated posting.',
  },
  ddproperty: {
    label: 'DDproperty',
    type: 'property_portal',
    postingMode: 'assisted',
    automationLevel: 'browser_assisted',
    platformUrl: 'https://www.ddproperty.com/',
    evidence: 'Priority Thai property portal for condo, house, and investment search traffic.',
    postingMechanism: 'Open DDproperty posting flow, map portal-ready copy and structured facts into the listing form, upload media, then save/publish.',
    requiredFields: ['portal title', 'portal body', 'property type', 'price', 'location', 'area', 'photos', 'contact method'],
    checklist: ['Use platform-neutral listing version', 'Confirm property type and size units', 'Upload enough interior/exterior photos', 'Save resulting portal URL', 'Mark publication posted'],
    operatorNotes: 'Strong portal for Thailand rentals. Best used with browser-assisted field mapping.',
  },
  livinginsider: {
    label: 'LivingInsider',
    type: 'property_portal',
    postingMode: 'assisted',
    automationLevel: 'browser_assisted',
    platformUrl: 'https://www.livinginsider.com/',
    evidence: 'High relevance for condo/apartment rental discovery in Thailand, especially Bangkok-focused search behavior.',
    postingMechanism: 'Prepare condo-friendly Thai copy, size, price, transport/landmark highlights, then open the portal posting flow and submit the draft.',
    requiredFields: ['thai title', 'portal body', 'price', 'district/area', 'size', 'photos', 'contact method'],
    checklist: ['Highlight BTS/MRT if available', 'Use condo wording familiar to Thai renters', 'Check image order', 'Save external listing URL'],
    operatorNotes: 'Especially useful for condos and apartments. Keep headline and nearby transport details strong.',
  },
  kaidee_property: {
    label: 'Kaidee Property',
    type: 'property_portal',
    postingMode: 'assisted',
    automationLevel: 'browser_assisted',
    platformUrl: 'https://baan.kaidee.com/c2-realestate',
    evidence: 'Kaidee exposes Kaidee Property, a visible ลงขาย seller flow, and seller tooling/back-office for managing listings. The property section supports buying, selling, and renting online.',
    postingMechanism: 'Open Kaidee Property seller flow, fill the listing using prepared campaign payloads, then save the external listing URL back into the platform.',
    requiredFields: ['thai title', 'thai body', 'price', 'property category', 'location summary', 'photos', 'contact method'],
    checklist: ['Use seller flow / ลงขาย', 'Confirm category and location', 'Attach clean lead photos', 'Capture posted URL', 'Mark status posted or retry'],
    operatorNotes: 'Useful marketplace + property vertical hybrid for organic listings.',
  },
  dotproperty: {
    label: 'Dot Property',
    type: 'property_portal',
    postingMode: 'assisted',
    automationLevel: 'browser_assisted',
    platformUrl: 'https://info.proppit.com/en/list-your-property-thai',
    evidence: 'Dot Property visibly links ลงประกาศ to the Proppit list-your-property flow. Proppit states it reaches Dot Property Group’s high-search Thailand network for owners, agents, and projects posting sale/rent listings.',
    postingMechanism: 'Use campaign copy plus structured unit facts to fill the Proppit / Dot Property listing flow and publish to the portal network.',
    requiredFields: ['thai title', 'portal body', 'price', 'district/province', 'property details', 'photos', 'contact method'],
    checklist: ['Use portal-ready variant', 'Check network-facing property details', 'Upload enough photos', 'Save network listing URL', 'Update publication timestamp'],
    operatorNotes: 'Strong Thai property-network target, especially for searchable organic portal exposure.',
  },
  renthub: {
    label: 'RentHub',
    type: 'property_portal',
    postingMode: 'automated',
    automationLevel: 'browser_assisted',
    platformUrl: 'https://renthub.in.th/',
    evidence: 'RentHub is a Thai rental-focused portal with email/password login, making it ideal for first Ghost Operator automated posting test.',
    postingMechanism: 'Ghost Operator logs in with email/password, navigates to the listing form, fills title/description/price/area/bedrooms/bathrooms, uploads photos, and submits. Screenshot on failure captures real DOM selectors.',
    requiredFields: ['thai title', 'portal body', 'price', 'area (sqm)', 'bedrooms', 'bathrooms', 'floor', 'photos'],
    checklist: ['Login flow uses email/password (no OAuth)', 'Fill all required fields from campaign payload', 'Upload at least 1 property photo', 'Submit and capture resulting listing URL', 'Ghost Operator callback updates publication status'],
    operatorNotes: 'First Ghost Operator target. Uses browser_assisted automation via Playwright. Selectors are placeholder — first live-fire run will capture real DOM for refinement.',
  },
  website_listing: {
    label: 'Website Listing',
    type: 'website',
    postingMode: 'automated',
    automationLevel: 'internal_automated',
    platformUrl: '/listings',
    evidence: 'First-party website listing is fully controlled and does not depend on platform moderation or ad spend.',
    postingMechanism: 'Publish the campaign payload into the internal website listing feed and use it as the canonical organic listing source for sharing and portal syndication.',
    requiredFields: ['thai title', 'thai body', 'english title', 'english body', 'price', 'location summary', 'contact method'],
    checklist: ['Publish internal listing first', 'Use as source for portal syndication', 'Keep map/contact info current', 'Track traffic and lead capture separately'],
    operatorNotes: 'Fastest and most controllable organic channel. Good default publication target before external portals.',
  },
};

export function getOrganicPostingChannel(channelCode?: string | null) {
  if (!channelCode) {
    return null;
  }

  return ORGANIC_POSTING_CHANNELS[channelCode] ?? null;
}
