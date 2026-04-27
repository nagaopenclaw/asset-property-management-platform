INSERT INTO listing_channels (channel_code, channel_name, channel_type)
VALUES
    ('facebook_marketplace', 'Facebook Marketplace', 'facebook'),
    ('facebook_groups', 'Facebook Groups', 'facebook'),
    ('line_openchat', 'LINE OpenChat', 'line'),
    ('ddproperty', 'DDproperty', 'property_portal'),
    ('livinginsider', 'LivingInsider', 'property_portal'),
    ('kaidee_property', 'Kaidee Property', 'property_portal'),
    ('dotproperty', 'Dot Property', 'property_portal'),
    ('website_listing', 'Website Listing', 'internal_site')
ON CONFLICT (channel_code) DO UPDATE
SET
    channel_name = EXCLUDED.channel_name,
    channel_type = EXCLUDED.channel_type,
    updated_at = now();
