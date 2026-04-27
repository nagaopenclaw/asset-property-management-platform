import { PrismaClient, ListingChannelType, PropertyStatus, PropertyType, OwnershipType, UnitType, OccupancyStatus, ListingStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const portfolio = await prisma.portfolio.upsert({
    where: { code: 'MAIN' },
    update: {
      name: 'Main Portfolio',
      defaultCurrency: 'THB',
      timezone: 'Asia/Bangkok',
    },
    create: {
      code: 'MAIN',
      name: 'Main Portfolio',
      defaultCurrency: 'THB',
      timezone: 'Asia/Bangkok',
    },
  });

  const channels = [
    { channelCode: 'facebook_marketplace', channelName: 'Facebook Marketplace', channelType: ListingChannelType.FACEBOOK },
    { channelCode: 'facebook_groups', channelName: 'Facebook Groups', channelType: ListingChannelType.FACEBOOK },
    { channelCode: 'line_openchat', channelName: 'LINE OpenChat', channelType: ListingChannelType.LINE },
    { channelCode: 'ddproperty', channelName: 'DDproperty', channelType: ListingChannelType.PROPERTY_PORTAL },
    { channelCode: 'livinginsider', channelName: 'LivingInsider', channelType: ListingChannelType.PROPERTY_PORTAL },
    { channelCode: 'kaidee_property', channelName: 'Kaidee Property', channelType: ListingChannelType.PROPERTY_PORTAL },
    { channelCode: 'dotproperty', channelName: 'Dot Property', channelType: ListingChannelType.PROPERTY_PORTAL },
    { channelCode: 'renthub', channelName: 'RentHub', channelType: ListingChannelType.PROPERTY_PORTAL },
    { channelCode: 'website_listing', channelName: 'Website Listing', channelType: ListingChannelType.INTERNAL_SITE },
  ];

  for (const channel of channels) {
    await prisma.listingChannel.upsert({
      where: { channelCode: channel.channelCode },
      update: {
        channelName: channel.channelName,
        channelType: channel.channelType,
        isActive: true,
      },
      create: {
        ...channel,
        isActive: true,
      },
    });
  }

  const shouldSeedExample = process.env.SEED_DEMO_DATA === '1';
  const propertyCount = await prisma.property.count();

  if (shouldSeedExample && propertyCount === 0) {
    const property = await prisma.property.create({
      data: {
        portfolioId: portfolio.id,
        propertyCode: 'DEMO-001',
        propertyName: 'บ้านตัวอย่างสุขุมวิท',
        propertyType: PropertyType.HOUSE,
        ownershipType: OwnershipType.FREEHOLD,
        addressLine1: 'สุขุมวิท 71',
        district: 'วัฒนา',
        province: 'กรุงเทพมหานคร',
        usableAreaSqm: 180,
        status: PropertyStatus.ACTIVE,
        notes: 'Demo property for the MVP dashboard',
      },
    });

    await prisma.unit.create({
      data: {
        propertyId: property.id,
        unitCode: 'HOUSE-A',
        unitName: 'บ้านหลัก',
        unitType: UnitType.WHOLE_PROPERTY,
        areaSqm: 180,
        bedroomCount: 3,
        bathroomCount: 2,
        marketRentAmount: 45000,
        securityDepositAmount: 90000,
        occupancyStatus: OccupancyStatus.VACANT,
        listingStatus: ListingStatus.READY_TO_LIST,
        publicSummary: 'บ้านเดี่ยวพร้อมอยู่ ใกล้รถไฟฟ้า',
      },
    });
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
