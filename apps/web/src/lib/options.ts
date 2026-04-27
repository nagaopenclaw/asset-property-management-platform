import {
  BillingCycle,
  CampaignStatus,
  LeadStatus,
  ListingStatus,
  OccupancyStatus,
  OwnershipType,
  PropertyType,
  PublicationStatus,
  TenantType,
  LeaseStatus,
  LeaseType,
  UnitType,
} from '@prisma/client';

export type Option<T extends string> = {
  value: T;
  label: string;
  thaiLabel?: string;
};

export const propertyTypeOptions: Option<PropertyType>[] = [
  { value: 'LAND', label: 'Land', thaiLabel: 'ที่ดิน' },
  { value: 'HOUSE', label: 'House', thaiLabel: 'บ้าน' },
  { value: 'APARTMENT_BUILDING', label: 'Apartment Building', thaiLabel: 'อพาร์ตเมนต์' },
  { value: 'CONDO_UNIT', label: 'Condo Unit', thaiLabel: 'คอนโด' },
  { value: 'COMMERCIAL_BUILDING', label: 'Commercial Building', thaiLabel: 'อาคารพาณิชย์' },
  { value: 'WAREHOUSE', label: 'Warehouse', thaiLabel: 'โกดัง' },
  { value: 'OFFICE', label: 'Office', thaiLabel: 'สำนักงาน' },
  { value: 'MIXED_USE', label: 'Mixed Use', thaiLabel: 'ผสมผสาน' },
  { value: 'OTHER', label: 'Other', thaiLabel: 'อื่น ๆ' },
];

export const ownershipTypeOptions: Option<OwnershipType>[] = [
  { value: 'FREEHOLD', label: 'Freehold', thaiLabel: 'กรรมสิทธิ์' },
  { value: 'LEASEHOLD', label: 'Leasehold', thaiLabel: 'สิทธิการเช่า' },
  { value: 'MANAGED', label: 'Managed', thaiLabel: 'บริหารจัดการแทน' },
];

export const unitTypeOptions: Option<UnitType>[] = [
  { value: 'WHOLE_PROPERTY', label: 'Whole Property', thaiLabel: 'ทั้งทรัพย์' },
  { value: 'ROOM', label: 'Room', thaiLabel: 'ห้อง' },
  { value: 'APARTMENT', label: 'Apartment', thaiLabel: 'อพาร์ตเมนต์' },
  { value: 'CONDO', label: 'Condo', thaiLabel: 'คอนโด' },
  { value: 'OFFICE_SUITE', label: 'Office Suite', thaiLabel: 'ห้องสำนักงาน' },
  { value: 'RETAIL_SPACE', label: 'Retail Space', thaiLabel: 'พื้นที่ร้านค้า' },
  { value: 'WAREHOUSE_BAY', label: 'Warehouse Bay', thaiLabel: 'ล็อกโกดัง' },
  { value: 'LAND_PLOT', label: 'Land Plot', thaiLabel: 'แปลงที่ดิน' },
  { value: 'PARKING_SPACE', label: 'Parking Space', thaiLabel: 'ที่จอดรถ' },
  { value: 'OTHER', label: 'Other', thaiLabel: 'อื่น ๆ' },
];

export const occupancyOptions: Option<OccupancyStatus>[] = [
  { value: 'OCCUPIED', label: 'Occupied', thaiLabel: 'มีผู้เช่า' },
  { value: 'VACANT', label: 'Vacant', thaiLabel: 'ว่าง' },
  { value: 'RESERVED', label: 'Reserved', thaiLabel: 'จองไว้' },
  { value: 'MAINTENANCE', label: 'Maintenance', thaiLabel: 'ซ่อมบำรุง' },
  { value: 'BLOCKED', label: 'Blocked', thaiLabel: 'งดใช้งาน' },
];

export const listingStatusOptions: Option<ListingStatus>[] = [
  { value: 'NOT_READY', label: 'Not Ready', thaiLabel: 'ยังไม่พร้อมปล่อย' },
  { value: 'READY_TO_LIST', label: 'Ready to List', thaiLabel: 'พร้อมลงประกาศ' },
  { value: 'LISTED', label: 'Listed', thaiLabel: 'ลงประกาศแล้ว' },
  { value: 'PAUSED', label: 'Paused', thaiLabel: 'พักประกาศ' },
  { value: 'LEASED', label: 'Leased', thaiLabel: 'ปล่อยเช่าแล้ว' },
];

export const tenantTypeOptions: Option<TenantType>[] = [
  { value: 'INDIVIDUAL', label: 'Individual', thaiLabel: 'บุคคลธรรมดา' },
  { value: 'COMPANY', label: 'Company', thaiLabel: 'นิติบุคคล' },
];

export const leaseStatusOptions: Option<LeaseStatus>[] = [
  { value: 'DRAFT', label: 'Draft', thaiLabel: 'ร่าง' },
  { value: 'PENDING_SIGNATURE', label: 'Pending Signature', thaiLabel: 'รอลงนาม' },
  { value: 'ACTIVE', label: 'Active', thaiLabel: 'ใช้งานอยู่' },
  { value: 'ENDING_SOON', label: 'Ending Soon', thaiLabel: 'ใกล้หมดสัญญา' },
  { value: 'EXPIRED', label: 'Expired', thaiLabel: 'หมดสัญญา' },
  { value: 'TERMINATED', label: 'Terminated', thaiLabel: 'ยกเลิก' },
  { value: 'RENEWED', label: 'Renewed', thaiLabel: 'ต่อสัญญา' },
  { value: 'CANCELLED', label: 'Cancelled', thaiLabel: 'ยกเลิกก่อนเริ่ม' },
];

export const leaseTypeOptions: Option<LeaseType>[] = [
  { value: 'RESIDENTIAL', label: 'Residential', thaiLabel: 'พักอาศัย' },
  { value: 'COMMERCIAL', label: 'Commercial', thaiLabel: 'เชิงพาณิชย์' },
  { value: 'LAND', label: 'Land', thaiLabel: 'ที่ดิน' },
  { value: 'STORAGE', label: 'Storage', thaiLabel: 'เก็บของ' },
  { value: 'PARKING', label: 'Parking', thaiLabel: 'ที่จอดรถ' },
  { value: 'MIXED', label: 'Mixed', thaiLabel: 'ผสม' },
];

export const billingCycleOptions: Option<BillingCycle>[] = [
  { value: 'MONTHLY', label: 'Monthly', thaiLabel: 'รายเดือน' },
  { value: 'QUARTERLY', label: 'Quarterly', thaiLabel: 'รายไตรมาส' },
  { value: 'YEARLY', label: 'Yearly', thaiLabel: 'รายปี' },
  { value: 'CUSTOM', label: 'Custom', thaiLabel: 'กำหนดเอง' },
];

export const campaignStatusOptions: Option<CampaignStatus>[] = [
  { value: 'DRAFT', label: 'Draft', thaiLabel: 'ร่าง' },
  { value: 'COPY_GENERATING', label: 'Copy Generating', thaiLabel: 'กำลังสร้างข้อความ' },
  { value: 'AWAITING_REVIEW', label: 'Awaiting Review', thaiLabel: 'รอตรวจทาน' },
  { value: 'APPROVED', label: 'Approved', thaiLabel: 'พร้อมโพสต์' },
  { value: 'PUBLISHING', label: 'Publishing', thaiLabel: 'กำลังโพสต์' },
  { value: 'LIVE', label: 'Live', thaiLabel: 'โพสต์แล้ว' },
  { value: 'PAUSED', label: 'Paused', thaiLabel: 'พักไว้' },
  { value: 'CLOSED', label: 'Closed', thaiLabel: 'ปิดแล้ว' },
  { value: 'CONVERTED', label: 'Converted', thaiLabel: 'ปิดการเช่าได้แล้ว' },
];

export const publicationStatusOptions: Option<PublicationStatus>[] = [
  { value: 'DRAFT', label: 'Draft', thaiLabel: 'ร่าง' },
  { value: 'READY_TO_POST', label: 'Ready to Post', thaiLabel: 'พร้อมโพสต์' },
  { value: 'POSTED', label: 'Posted', thaiLabel: 'โพสต์แล้ว' },
  { value: 'RETRY', label: 'Retry', thaiLabel: 'ต้องแก้ไข / ลองใหม่' },
  { value: 'LEAD_RECEIVED', label: 'Lead Received', thaiLabel: 'มีผู้สนใจแล้ว' },
  { value: 'CLOSED', label: 'Closed', thaiLabel: 'ปิดช่องทางนี้แล้ว' },
  { value: 'FAILED', label: 'Failed', thaiLabel: 'ล้มเหลว' },
  { value: 'ARCHIVED', label: 'Archived', thaiLabel: 'เก็บถาวร' },
];

export const leadStatusOptions: Option<LeadStatus>[] = [
  { value: 'NEW', label: 'New', thaiLabel: 'ผู้สนใจใหม่' },
  { value: 'CONTACTED', label: 'Contacted', thaiLabel: 'ติดต่อแล้ว' },
  { value: 'FOLLOW_UP_NEEDED', label: 'Follow-up Needed', thaiLabel: 'ต้องติดตามต่อ' },
  { value: 'VIEWING_SCHEDULED', label: 'Viewing Scheduled', thaiLabel: 'นัดดูทรัพย์แล้ว' },
  { value: 'NEGOTIATING', label: 'Negotiating', thaiLabel: 'กำลังต่อรอง' },
  { value: 'RENTED', label: 'Rented', thaiLabel: 'ปิดเช่าได้แล้ว' },
  { value: 'LOST', label: 'Lost', thaiLabel: 'หลุดไปแล้ว' },
];

export const ACTIVE_LEASE_STATUSES: LeaseStatus[] = ['PENDING_SIGNATURE', 'ACTIVE', 'ENDING_SOON'];
export const OPEN_CAMPAIGN_STATUSES: CampaignStatus[] = ['DRAFT', 'COPY_GENERATING', 'AWAITING_REVIEW', 'APPROVED', 'PUBLISHING', 'LIVE', 'PAUSED'];
