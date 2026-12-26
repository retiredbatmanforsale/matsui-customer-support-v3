-- 004_seed_synthetic_environment_v3.sql

-- Deterministic, fictional dataset. Apply after migrations 001, 002 and 003.

BEGIN;

INSERT INTO customers (id, name, email, phone, status) VALUES
  ('8d150242-6b02-552c-a730-8feefe022cf5', 'Greenfield Compounds Limited', 'support.greenfield@example.test', '+91-90000-10001', 'active'),
  ('70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'Horizon Flexipack Industries', 'support.horizon@example.test', '+91-90000-10002', 'active'),
  ('bf808da5-976e-5b3d-9426-46d69971fef4', 'Meridian Tooling Systems', 'support.meridian@example.test', '+91-90000-10003', 'active') ON CONFLICT DO NOTHING;


INSERT INTO plants (id, customer_id, name, address, city, state, country) VALUES
  ('eb5374fa-6c15-5990-84ec-12f9acc5f5e8', '8d150242-6b02-552c-a730-8feefe022cf5', 'Vadodara Compounding Plant', 'Industrial Estate, Vadodara, Gujarat', 'Vadodara', 'Gujarat', 'India'),
  ('d521ae5a-24f8-5193-94d1-96b310c4f192', '8d150242-6b02-552c-a730-8feefe022cf5', 'Haridwar Film Plant', 'Industrial Estate, Haridwar, Uttarakhand', 'Haridwar', 'Uttarakhand', 'India'),
  ('d8333f57-3f93-5b1d-939c-96d2d12d3177', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'Bhiwadi Packaging Plant', 'Industrial Estate, Bhiwadi, Rajasthan', 'Bhiwadi', 'Rajasthan', 'India'),
  ('9a0994b0-664d-59d1-9dcc-d0e604813850', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'Jaipur Film Plant', 'Industrial Estate, Jaipur, Rajasthan', 'Jaipur', 'Rajasthan', 'India'),
  ('2540d70a-f63f-5866-98e8-5a1f3be98651', 'bf808da5-976e-5b3d-9426-46d69971fef4', 'Coimbatore Moulding Plant', 'Industrial Estate, Coimbatore, Tamil Nadu', 'Coimbatore', 'Tamil Nadu', 'India'),
  ('8c85dd63-4bc3-5963-aa79-d7bde9d8c6b3', 'bf808da5-976e-5b3d-9426-46d69971fef4', 'Hosur Components Plant', 'Industrial Estate, Hosur, Tamil Nadu', 'Hosur', 'Tamil Nadu', 'India') ON CONFLICT DO NOTHING;


INSERT INTO machines (id, customer_id, plant_id, serial_number, model, manufacturer, installation_date, status) VALUES
  ('e2bc6988-c5cf-5b53-947d-c8faba176064', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'GFC-DRY-101', 'DRY-220', 'Matsui', '2023-06-15', 'active'),
  ('e68c2522-b30d-547d-aa25-d9d939002c2e', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'GFC-DHD-102', 'DHD-170', 'Matsui', '2024-02-11', 'active'),
  ('4ed92612-12a4-5354-a660-d30678acf559', '8d150242-6b02-552c-a730-8feefe022cf5', 'd521ae5a-24f8-5193-94d1-96b310c4f192', 'GFC-CHL-103', 'CHL-095', 'Matsui', '2023-10-01', 'active'),
  ('5ef4b2c3-6bf1-5a97-a64a-42ff807f56fb', '8d150242-6b02-552c-a730-8feefe022cf5', 'd521ae5a-24f8-5193-94d1-96b310c4f192', 'GFC-MTC-104', 'MTC-110', 'Matsui', '2024-08-20', 'active'),
  ('3d266db2-4762-5660-a790-9981cee9688f', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'GFC-GR-105', 'GR-420', 'Matsui', '2022-04-05', 'under_maintenance'),
  ('dd426f0d-6baa-5693-b32c-405f10de5ad6', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'HFP-DRY-201', 'DRY-220', 'Matsui', '2024-03-10', 'active'),
  ('a1ac33f9-0a88-5548-b7de-af8c5eacd24b', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'HFP-DHD-202', 'DHD-170', 'Matsui', '2023-09-22', 'active'),
  ('6d8315fc-6c89-513b-a496-ad47e9d335a1', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '9a0994b0-664d-59d1-9dcc-d0e604813850', 'HFP-CHL-203', 'CHL-095', 'Matsui', '2025-01-14', 'active'),
  ('b8394d1c-b0e0-5eb8-98d2-25acfc65dfe1', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '9a0994b0-664d-59d1-9dcc-d0e604813850', 'HFP-MTC-204', 'MTC-110', 'Matsui', '2023-02-17', 'active'),
  ('c164af90-748a-58b2-8d8f-f4f02d053165', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'HFP-GR-205', 'GR-420', 'Matsui', '2024-11-01', 'active'),
  ('01c4ed43-1e9c-5e5d-b83d-6096abd6a778', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', 'MTP-DRY-301', 'DRY-220', 'Matsui', '2025-05-06', 'active'),
  ('fd382095-2eb4-587b-8b9c-8df493009c10', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', 'MTP-DHD-302', 'DHD-170', 'Matsui', '2022-12-12', 'active'),
  ('3a52bcf3-9bbc-588d-9c9d-3f8f7b3f4fbd', 'bf808da5-976e-5b3d-9426-46d69971fef4', '8c85dd63-4bc3-5963-aa79-d7bde9d8c6b3', 'MTP-CHL-303', 'CHL-095', 'Matsui', '2024-07-07', 'active'),
  ('0ca8d4e4-4da8-577a-aaa4-f857d074bcac', 'bf808da5-976e-5b3d-9426-46d69971fef4', '8c85dd63-4bc3-5963-aa79-d7bde9d8c6b3', 'MTP-MTC-304', 'MTC-110', 'Matsui', '2025-02-02', 'active'),
  ('846fb05a-92d4-5b48-85a1-f8199c69d616', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', 'MTP-GR-305', 'GR-420', 'Matsui', '2022-03-18', 'active') ON CONFLICT DO NOTHING;


INSERT INTO contacts (id, customer_id, plant_id, full_name, email, phone, role, is_authorized, can_raise_tickets, can_place_orders) VALUES
  ('284a0bd8-b2e1-5d11-bf6e-07d7f9d0ed3b', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'GFC Maintenance Manager', 'apx.mgr@example.test', '+91-91111-0001', 'maintenance_manager', TRUE, TRUE, TRUE),
  ('4fc1bb31-ffbe-52f3-b82d-ca7bcd07051c', '8d150242-6b02-552c-a730-8feefe022cf5', 'd521ae5a-24f8-5193-94d1-96b310c4f192', 'GFC Shift Operator', 'apx.opr@example.test', '+91-91111-0002', 'plant_operator', TRUE, FALSE, FALSE),
  ('29a77e06-130c-567f-bc5d-7cafe6249486', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'GFC Procurement Lead', 'apx.buy@example.test', '+91-91111-0003', 'procurement_manager', TRUE, FALSE, TRUE),
  ('95a23b9e-d7b1-5157-a36d-3e232094c19c', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'HFP Maintenance Manager', 'nsp.mgr@example.test', '+91-91111-0004', 'maintenance_manager', TRUE, TRUE, TRUE),
  ('264ac018-8e79-5fcd-8998-4a00da500adc', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '9a0994b0-664d-59d1-9dcc-d0e604813850', 'HFP Shift Operator', 'nsp.opr@example.test', '+91-91111-0005', 'plant_operator', TRUE, FALSE, FALSE),
  ('f960dc83-3ccd-5d90-a86d-e729ae0e0a53', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'HFP Procurement Lead', 'nsp.buy@example.test', '+91-91111-0006', 'procurement_manager', TRUE, FALSE, TRUE),
  ('e3d206d7-f7eb-54b1-be83-b9d0fb8346e7', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', 'MTP Maintenance Manager', 'vtx.mgr@example.test', '+91-91111-0007', 'maintenance_manager', TRUE, TRUE, TRUE),
  ('3798e8d8-59b2-57e6-875c-86a2a03cd10c', 'bf808da5-976e-5b3d-9426-46d69971fef4', '8c85dd63-4bc3-5963-aa79-d7bde9d8c6b3', 'MTP Shift Operator', 'vtx.opr@example.test', '+91-91111-0008', 'plant_operator', TRUE, FALSE, FALSE),
  ('f5529eae-489f-5b89-bd96-f494d4e561a0', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', 'MTP Procurement Lead', 'vtx.buy@example.test', '+91-91111-0009', 'procurement_manager', TRUE, FALSE, TRUE) ON CONFLICT DO NOTHING;


INSERT INTO spare_parts (id, part_number, part_name, description, category, unit, list_price, lead_time_days, active) VALUES
  ('7c4bedf8-f2d0-51f8-8ce1-5dd53e7ffdca', 'FLT-DRY-21', 'DRY-220 intake filter cartridge', 'Synthetic replacement component for DRY-220 intake filter cartridge.', 'Filtration', 'each', 4200, 5, TRUE),
  ('6cc1b383-b5b8-5157-ba8e-eacdd0ea7e14', 'SNS-DRY-22', 'DRY-220 airflow feedback sensor', 'Synthetic replacement component for DRY-220 airflow feedback sensor.', 'Sensor', 'each', 8700, 12, TRUE),
  ('08402526-7109-5a42-afaa-9e8769f3475f', 'HTR-DRY-23', 'DRY-220 regeneration heater assembly', 'Synthetic replacement component for DRY-220 regeneration heater assembly.', 'Heater', 'each', 18500, 21, TRUE),
  ('1de98d0f-1efb-5f8b-b05d-1588dc18ab65', 'FLT-DHD-31', 'DHD-170 intake filter element', 'Synthetic replacement component for DHD-170 intake filter element.', 'Filtration', 'each', 3900, 5, TRUE),
  ('e05bb690-13f9-5c85-86b2-bd08d803dff0', 'DPT-DHD-32', 'DHD-170 dew-point probe', 'Synthetic replacement component for DHD-170 dew-point probe.', 'Sensor', 'each', 11200, 14, TRUE),
  ('677c7884-ceaa-5660-9ac4-ce7aa7f58b5d', 'HTR-DHD-33', 'DHD-170 regeneration heater', 'Synthetic replacement component for DHD-170 regeneration heater.', 'Heater', 'each', 17200, 18, TRUE),
  ('3e0b28e0-765f-5ee5-b055-99d04b3827db', 'PMP-CHL-41', 'CHL-095 circulation pump', 'Synthetic replacement component for CHL-095 circulation pump.', 'Pump', 'each', 22400, 15, TRUE),
  ('17dd2b8b-f251-5c6d-850a-9c5f77780073', 'FLW-CHL-42', 'CHL-095 flow switch', 'Synthetic replacement component for CHL-095 flow switch.', 'Sensor', 'each', 5600, 7, TRUE),
  ('0b54a1c4-250a-5cf7-8c1c-f132b937da08', 'STR-CHL-43', 'CHL-095 water strainer element', 'Synthetic replacement component for CHL-095 water strainer element.', 'Filtration', 'each', 1800, 3, TRUE),
  ('d751976d-5bc4-55f6-ad47-8fcf55a3cc29', 'TMP-MTC-51', 'MTC-110 temperature sensor', 'Synthetic replacement component for MTC-110 temperature sensor.', 'Sensor', 'each', 6400, 8, TRUE),
  ('e61e67a8-2d54-5e18-883a-97aa78ebd5a7', 'VAL-MTC-52', 'MTC-110 control valve assembly', 'Synthetic replacement component for MTC-110 control valve assembly.', 'Valve', 'each', 15600, 16, TRUE),
  ('b0e43a3e-e4d1-577d-992d-02456f43adec', 'FLT-MTC-53', 'MTC-110 return-line filter', 'Synthetic replacement component for MTC-110 return-line filter.', 'Filtration', 'each', 2100, 4, TRUE),
  ('d84bb23e-0319-56b0-a6ca-73a055f98748', 'BLT-GR-61', 'GR-420 cutter drive belt', 'Synthetic replacement component for GR-420 cutter drive belt.', 'Drive', 'each', 4900, 6, TRUE),
  ('d01d1ba8-0221-5892-b591-6681aaca7c9a', 'BRG-GR-62', 'GR-420 rotor bearing kit', 'Synthetic replacement component for GR-420 rotor bearing kit.', 'Bearing', 'kit', 13800, 12, TRUE),
  ('aa0d3a2b-c473-5100-bcf5-7a9631b382fd', 'KNF-GR-63', 'GR-420 cutter knife set', 'Synthetic replacement component for GR-420 cutter knife set.', 'Cutting', 'set', 26500, 20, TRUE) ON CONFLICT DO NOTHING;


INSERT INTO machine_part_compatibility (id, machine_model, spare_part_id, fitment_notes) VALUES
  ('868b64a7-0cb5-5b13-ab54-1fa0e5d851ed', 'DRY-220', '7c4bedf8-f2d0-51f8-8ce1-5dd53e7ffdca', 'Listed fitment for DRY-220; confirm machine serial and revision before order.'),
  ('6d4fc47c-3484-5238-b7a4-1fb9b6fe9e64', 'DRY-220', '6cc1b383-b5b8-5157-ba8e-eacdd0ea7e14', 'Listed fitment for DRY-220; confirm machine serial and revision before order.'),
  ('ef1e7d94-f397-527c-891e-5455cf3966fd', 'DRY-220', '08402526-7109-5a42-afaa-9e8769f3475f', 'Listed fitment for DRY-220; confirm machine serial and revision before order.'),
  ('484c539a-a602-52d3-a10a-77ea960a69cf', 'DHD-170', '1de98d0f-1efb-5f8b-b05d-1588dc18ab65', 'Listed fitment for DHD-170; confirm machine serial and revision before order.'),
  ('acd91d5c-bf6c-53d2-a122-6ab2f7eab20c', 'DHD-170', 'e05bb690-13f9-5c85-86b2-bd08d803dff0', 'Listed fitment for DHD-170; confirm machine serial and revision before order.'),
  ('ed4dfb5e-dd8d-5d32-b13a-b492c06a3c27', 'DHD-170', '677c7884-ceaa-5660-9ac4-ce7aa7f58b5d', 'Listed fitment for DHD-170; confirm machine serial and revision before order.'),
  ('8487b581-496e-5de6-a6c7-c37360ea6209', 'CHL-095', '3e0b28e0-765f-5ee5-b055-99d04b3827db', 'Listed fitment for CHL-095; confirm machine serial and revision before order.'),
  ('ffd224ef-7a71-50d0-a2a3-31de2178021c', 'CHL-095', '17dd2b8b-f251-5c6d-850a-9c5f77780073', 'Listed fitment for CHL-095; confirm machine serial and revision before order.'),
  ('767fd6ed-0cc3-5d1b-b00b-626e511d1c4c', 'CHL-095', '0b54a1c4-250a-5cf7-8c1c-f132b937da08', 'Listed fitment for CHL-095; confirm machine serial and revision before order.'),
  ('12903721-3017-577d-9d7a-fb2e30b532e9', 'MTC-110', 'd751976d-5bc4-55f6-ad47-8fcf55a3cc29', 'Listed fitment for MTC-110; confirm machine serial and revision before order.'),
  ('761fee97-0150-5877-981d-6409162a3434', 'MTC-110', 'e61e67a8-2d54-5e18-883a-97aa78ebd5a7', 'Listed fitment for MTC-110; confirm machine serial and revision before order.'),
  ('63ccb17d-0d77-5588-9c69-0bcb20be0763', 'MTC-110', 'b0e43a3e-e4d1-577d-992d-02456f43adec', 'Listed fitment for MTC-110; confirm machine serial and revision before order.'),
  ('4fe350fa-5137-5f49-b926-832b728967a2', 'GR-420', 'd84bb23e-0319-56b0-a6ca-73a055f98748', 'Listed fitment for GR-420; confirm machine serial and revision before order.'),
  ('71413df5-fb1c-5046-b9b3-84aa5e06fa25', 'GR-420', 'd01d1ba8-0221-5892-b591-6681aaca7c9a', 'Listed fitment for GR-420; confirm machine serial and revision before order.'),
  ('3b36c76d-e671-5e2f-a558-baa259a64218', 'GR-420', 'aa0d3a2b-c473-5100-bcf5-7a9631b382fd', 'Listed fitment for GR-420; confirm machine serial and revision before order.') ON CONFLICT DO NOTHING;


INSERT INTO service_locations (id, location_code, location_name, city, state, country) VALUES
  ('6dace445-dc0e-5a24-b097-7c8b041fd20d', 'MTS-VAD', 'Vadodara Service Depot', 'Vadodara', 'Gujarat', 'India'),
  ('c577ebe0-4013-5b41-900b-aa3fe2e17c18', 'MTS-JAI', 'North Service Depot', 'Jaipur', 'Rajasthan', 'India'),
  ('623f0e96-8f26-51f5-a52d-1a48a8d4c271', 'MTS-COI', 'West Service Depot', 'Coimbatore', 'Tamil Nadu', 'India') ON CONFLICT DO NOTHING;


INSERT INTO inventory (id, spare_part_id, service_location_id, quantity_on_hand, quantity_reserved, reorder_level, last_counted_at) VALUES
  ('8b99fe2d-0bbf-5b94-b2b7-a215cb6ffd31', '7c4bedf8-f2d0-51f8-8ce1-5dd53e7ffdca', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 1, 1, 2, '2026-12-20T09:00:00+05:30'),
  ('c2267075-1068-5133-8f42-b03c9a8e5abf', '7c4bedf8-f2d0-51f8-8ce1-5dd53e7ffdca', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('ca0c91bc-9e1a-55b2-abfe-1edef1656089', '7c4bedf8-f2d0-51f8-8ce1-5dd53e7ffdca', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 2, 1, 2, '2026-12-20T09:00:00+05:30'),
  ('e0979956-0ec5-5121-afde-52565dc75f7e', '6cc1b383-b5b8-5157-ba8e-eacdd0ea7e14', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('eb76e13f-d99f-56e4-a3c6-ebe062a6a43c', '6cc1b383-b5b8-5157-ba8e-eacdd0ea7e14', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('62e2e415-944c-5407-9e9b-84e7dac90bf2', '6cc1b383-b5b8-5157-ba8e-eacdd0ea7e14', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 3, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('78e90ee5-2b44-553e-b0c6-47bbcb0e541a', '08402526-7109-5a42-afaa-9e8769f3475f', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 3, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('f2177821-d162-54b1-9a9d-53fbe15adc62', '08402526-7109-5a42-afaa-9e8769f3475f', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('5f00e17c-a563-5b14-b002-e672493a1310', '08402526-7109-5a42-afaa-9e8769f3475f', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 4, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('6371d258-0fc8-505f-9dce-2f63f0072771', '1de98d0f-1efb-5f8b-b05d-1588dc18ab65', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 4, 1, 2, '2026-12-20T09:00:00+05:30'),
  ('32e7c3ea-1416-5845-b3c9-245e91a54acc', '1de98d0f-1efb-5f8b-b05d-1588dc18ab65', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('ff04229a-5435-52a4-92c6-ba0b6ac87e2a', '1de98d0f-1efb-5f8b-b05d-1588dc18ab65', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 5, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('5399c7a4-cd1a-5f82-83d9-26005f29a9a1', 'e05bb690-13f9-5c85-86b2-bd08d803dff0', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 5, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('eeb732a4-2eb6-546f-accd-46aefea76f6c', 'e05bb690-13f9-5c85-86b2-bd08d803dff0', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('fe4c2c08-866c-50b7-b9b1-4e66d9e01635', 'e05bb690-13f9-5c85-86b2-bd08d803dff0', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('30e2eb12-267e-5770-83f3-13c01ad506f6', '677c7884-ceaa-5660-9ac4-ce7aa7f58b5d', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 1, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('51db9b40-f871-5d3d-9183-d75430e361f6', '677c7884-ceaa-5660-9ac4-ce7aa7f58b5d', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('2b013024-796a-52ff-b1ae-b78176aad786', '677c7884-ceaa-5660-9ac4-ce7aa7f58b5d', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 1, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('6b2a34eb-8a74-5a2c-ab86-070f083d43c3', '3e0b28e0-765f-5ee5-b055-99d04b3827db', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 2, 1, 2, '2026-12-20T09:00:00+05:30'),
  ('5c29dc49-470a-5b0d-a11e-846254f996d3', '3e0b28e0-765f-5ee5-b055-99d04b3827db', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('e231c37a-2b9e-501f-9b2d-b5a727220554', '3e0b28e0-765f-5ee5-b055-99d04b3827db', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('ecad0d8d-408d-509a-9ade-e9f04420b99a', '17dd2b8b-f251-5c6d-850a-9c5f77780073', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 3, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('d604353e-c618-51ef-a490-9bc937840e22', '17dd2b8b-f251-5c6d-850a-9c5f77780073', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('2f87d1dc-6367-5958-9691-d7b17b7379cd', '17dd2b8b-f251-5c6d-850a-9c5f77780073', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 3, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('82bd99a9-ed65-5eec-90a0-8df6d18ca846', '0b54a1c4-250a-5cf7-8c1c-f132b937da08', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 4, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('32de7d6b-ea6e-59da-9539-116cbcfe2d32', '0b54a1c4-250a-5cf7-8c1c-f132b937da08', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('1a4d3763-ec27-5b6d-bac1-a42a3132a134', '0b54a1c4-250a-5cf7-8c1c-f132b937da08', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 4, 1, 2, '2026-12-20T09:00:00+05:30'),
  ('684535a0-fae3-5613-bc34-2159da3e6803', 'd751976d-5bc4-55f6-ad47-8fcf55a3cc29', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 5, 1, 2, '2026-12-20T09:00:00+05:30'),
  ('49bceb67-4d4b-5828-aca7-367770b1f6a5', 'd751976d-5bc4-55f6-ad47-8fcf55a3cc29', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('e814664c-0170-5204-9c87-8e514ac36c4b', 'd751976d-5bc4-55f6-ad47-8fcf55a3cc29', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 5, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('98a693d3-8773-5f19-b104-0df6dca92301', 'e61e67a8-2d54-5e18-883a-97aa78ebd5a7', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 1, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('96dff6ee-4cdd-557c-89c0-701d9eac262b', 'e61e67a8-2d54-5e18-883a-97aa78ebd5a7', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('dd9d3821-fbff-5afb-98f4-df8deb6df585', 'e61e67a8-2d54-5e18-883a-97aa78ebd5a7', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('a87dcd51-d505-5ad6-a19b-a663e8de0be0', 'b0e43a3e-e4d1-577d-992d-02456f43adec', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('e838609a-ad0f-5a95-8a44-20931e3288a1', 'b0e43a3e-e4d1-577d-992d-02456f43adec', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('ace559e3-5138-5c1c-a0ef-62f7a86238e8', 'b0e43a3e-e4d1-577d-992d-02456f43adec', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 1, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('281d3a7b-139e-5f32-9ba6-37e8d4b5a6e0', 'd84bb23e-0319-56b0-a6ca-73a055f98748', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 3, 1, 2, '2026-12-20T09:00:00+05:30'),
  ('e1a0cd1f-3a26-5100-8bd6-7d815508ba81', 'd84bb23e-0319-56b0-a6ca-73a055f98748', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('d49868a4-f10c-50ca-bb51-7414acadfb6f', 'd84bb23e-0319-56b0-a6ca-73a055f98748', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 2, 1, 2, '2026-12-20T09:00:00+05:30'),
  ('90b9a099-1aeb-5923-8b8b-e0b782ce29e9', 'd01d1ba8-0221-5892-b591-6681aaca7c9a', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 4, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('fd4a4ad4-32f0-5a52-ba44-ac0f390c92e9', 'd01d1ba8-0221-5892-b591-6681aaca7c9a', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 2, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('c4eb34a1-fad9-5841-ba04-3b4716d74f7a', 'd01d1ba8-0221-5892-b591-6681aaca7c9a', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 3, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('eb4ff271-4807-5057-b10e-d1e4580a8cec', 'aa0d3a2b-c473-5100-bcf5-7a9631b382fd', '6dace445-dc0e-5a24-b097-7c8b041fd20d', 5, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('1bb346d2-7c73-51be-9a38-eb25d8965176', 'aa0d3a2b-c473-5100-bcf5-7a9631b382fd', 'c577ebe0-4013-5b41-900b-aa3fe2e17c18', 0, 0, 2, '2026-12-20T09:00:00+05:30'),
  ('96ec2178-2889-554f-b4dd-05b870b168c9', 'aa0d3a2b-c473-5100-bcf5-7a9631b382fd', '623f0e96-8f26-51f5-a52d-1a48a8d4c271', 4, 0, 2, '2026-12-20T09:00:00+05:30') ON CONFLICT DO NOTHING;


INSERT INTO service_contracts (id, customer_id, machine_id, contract_number, type, status, start_date, end_date, covered_services, annual_visit_limit, breakdown_visit_fee) VALUES
  ('8f541b50-7a49-56c3-aa89-7ca4e2538a0f', '8d150242-6b02-552c-a730-8feefe022cf5', 'e2bc6988-c5cf-5b53-947d-c8faba176064', 'GFC-WAR-001', 'warranty', 'expired', '2023-06-15', '2025-06-14', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('f1ff0bfa-1292-5989-a1de-8bde9ec151bd', '8d150242-6b02-552c-a730-8feefe022cf5', 'e68c2522-b30d-547d-aa25-d9d939002c2e', 'GFC-WAR-002', 'warranty', 'expired', '2024-02-11', '2026-02-10', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('d2bad820-f3bd-55fd-8b7a-68cc6209c353', '8d150242-6b02-552c-a730-8feefe022cf5', '4ed92612-12a4-5354-a660-d30678acf559', 'GFC-WAR-003', 'warranty', 'expired', '2023-10-01', '2025-09-30', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('0259d128-e05f-5489-a92c-390a6de1eae8', '8d150242-6b02-552c-a730-8feefe022cf5', '5ef4b2c3-6bf1-5a97-a64a-42ff807f56fb', 'GFC-WAR-004', 'warranty', 'expired', '2024-08-20', '2026-08-19', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('0f771a92-f333-52ed-984d-1e9fdb665ade', '8d150242-6b02-552c-a730-8feefe022cf5', '3d266db2-4762-5660-a790-9981cee9688f', 'GFC-WAR-005', 'warranty', 'expired', '2022-04-05', '2024-04-04', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('a41b79b4-4002-500d-b25b-6d9ef35e3de4', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'dd426f0d-6baa-5693-b32c-405f10de5ad6', 'HFP-WAR-006', 'warranty', 'expired', '2024-03-10', '2026-03-09', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('36d3f27c-dc80-533f-ae7d-ac95642bdba2', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'a1ac33f9-0a88-5548-b7de-af8c5eacd24b', 'HFP-WAR-007', 'warranty', 'expired', '2023-09-22', '2025-09-21', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('db1e8750-d7cf-57d7-8235-fd6a229323eb', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '6d8315fc-6c89-513b-a496-ad47e9d335a1', 'HFP-WAR-008', 'warranty', 'active', '2025-01-14', '2027-01-13', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('181b412e-a214-5f6e-80d3-3b159b84799b', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'b8394d1c-b0e0-5eb8-98d2-25acfc65dfe1', 'HFP-WAR-009', 'warranty', 'expired', '2023-02-17', '2025-02-16', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('1fea53f9-d492-500e-880e-51ce2d42fefa', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'c164af90-748a-58b2-8d8f-f4f02d053165', 'HFP-WAR-010', 'warranty', 'expired', '2024-11-01', '2026-10-31', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('3eb59f37-bac9-5589-a652-dffeeb2fc764', 'bf808da5-976e-5b3d-9426-46d69971fef4', '01c4ed43-1e9c-5e5d-b83d-6096abd6a778', 'MTP-WAR-011', 'warranty', 'active', '2025-05-06', '2027-05-05', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('e27c0663-cdd2-5109-b5e9-380bffe67362', 'bf808da5-976e-5b3d-9426-46d69971fef4', 'fd382095-2eb4-587b-8b9c-8df493009c10', 'MTP-WAR-012', 'warranty', 'expired', '2022-12-12', '2024-12-11', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('99376f8b-4c98-50b8-b250-289a9998a8ab', 'bf808da5-976e-5b3d-9426-46d69971fef4', '3a52bcf3-9bbc-588d-9c9d-3f8f7b3f4fbd', 'MTP-WAR-013', 'warranty', 'expired', '2024-07-07', '2026-07-06', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('d3a9210c-c093-5762-b70d-420c00c66d10', 'bf808da5-976e-5b3d-9426-46d69971fef4', '0ca8d4e4-4da8-577a-aaa4-f857d074bcac', 'MTP-WAR-014', 'warranty', 'active', '2025-02-02', '2027-02-01', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('9c3bd292-91be-55b2-b2a9-5e8687d48242', 'bf808da5-976e-5b3d-9426-46d69971fef4', '846fb05a-92d4-5b48-85a1-f8199c69d616', 'MTP-WAR-015', 'warranty', 'expired', '2022-03-18', '2024-03-17', ARRAY['manufacturing defects', 'control electronics subject to policy']::text[], NULL, NULL),
  ('84fefb15-74b3-5e34-af61-3571f4a1f297', '8d150242-6b02-552c-a730-8feefe022cf5', 'e68c2522-b30d-547d-aa25-d9d939002c2e', 'GFC-AMC-002', 'amc', 'active', '2026-03-01', '2027-02-28', ARRAY['scheduled preventive maintenance', 'remote troubleshooting', 'breakdown visit subject to contract terms']::text[], 3, 15000),
  ('e437b601-d3f4-5039-8a76-e331dbc336b0', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'a1ac33f9-0a88-5548-b7de-af8c5eacd24b', 'HFP-AMC-007', 'amc', 'active', '2026-01-01', '2027-12-31', ARRAY['scheduled preventive maintenance', 'remote troubleshooting', 'breakdown visit subject to contract terms']::text[], 4, 14500),
  ('504c46a7-7c7b-5018-baa4-fc1dee5a6994', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'b8394d1c-b0e0-5eb8-98d2-25acfc65dfe1', 'HFP-AMC-009', 'amc', 'active', '2026-06-01', '2027-05-31', ARRAY['scheduled preventive maintenance', 'remote troubleshooting', 'breakdown visit subject to contract terms']::text[], 2, 13000),
  ('6afe99a7-5356-54df-b1ea-b19b1ee40896', 'bf808da5-976e-5b3d-9426-46d69971fef4', '846fb05a-92d4-5b48-85a1-f8199c69d616', 'MTP-AMC-015', 'amc', 'active', '2026-02-01', '2027-01-31', ARRAY['scheduled preventive maintenance', 'remote troubleshooting', 'breakdown visit subject to contract terms']::text[], 3, 18000),
  ('f81621be-38de-5d2c-9dc7-888d70cf2f63', '8d150242-6b02-552c-a730-8feefe022cf5', 'e2bc6988-c5cf-5b53-947d-c8faba176064', 'GFC-AMC-001', 'amc', 'active', '2026-01-01', '2027-12-31', ARRAY['scheduled preventive maintenance', 'remote troubleshooting', 'breakdown visit subject to contract terms']::text[], 4, 12500),
  ('2ed7bf19-c195-59f3-8476-51b3c4c1bbaf', '8d150242-6b02-552c-a730-8feefe022cf5', '4ed92612-12a4-5354-a660-d30678acf559', 'GFC-AMC-003', 'amc', 'active', '2026-04-01', '2027-03-31', ARRAY['scheduled preventive maintenance', 'remote troubleshooting', 'breakdown visit subject to contract terms']::text[], 4, 11000),
  ('e4865131-283a-57d4-b3d0-108e00f8f76c', 'bf808da5-976e-5b3d-9426-46d69971fef4', '01c4ed43-1e9c-5e5d-b83d-6096abd6a778', 'MTP-AMC-011', 'amc', 'active', '2026-07-01', '2027-06-30', ARRAY['scheduled preventive maintenance', 'remote troubleshooting', 'breakdown visit subject to contract terms']::text[], 4, 12000) ON CONFLICT DO NOTHING;


INSERT INTO tickets (id, ticket_number, customer_id, plant_id, machine_id, title, description, status, priority, error_code, created_at, resolved_at) VALUES
  ('1081b708-cab4-546c-b6f3-45921cc0500c', 'MTS-4001', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'e2bc6988-c5cf-5b53-947d-c8faba176064', 'Airflow feedback below expected range', 'Operator reported DRY-E12 during production; display showed airflow feedback below the configured band.', 'resolved', 'medium', 'DRY-E12', '2025-11-03T09:00:00+05:30', '2025-11-10T17:00:00+05:30'),
  ('4ba112cc-51bf-5a74-b430-e31a50eb1603', 'MTS-4002', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'e68c2522-b30d-547d-aa25-d9d939002c2e', 'Dew point remains above target', 'Dryer dew point remained above the configured target after regeneration.', 'resolved', 'medium', 'DHD-E11', '2026-05-10T09:00:00+05:30', '2026-05-14T17:00:00+05:30'),
  ('1f042740-36b4-54b9-8ddc-16768960bdf1', 'MTS-4003', '8d150242-6b02-552c-a730-8feefe022cf5', 'd521ae5a-24f8-5193-94d1-96b310c4f192', '4ed92612-12a4-5354-a660-d30678acf559', 'Process water flow feedback low', 'Chiller indicated process-water flow feedback below its configured threshold.', 'resolved', 'medium', 'CHL-F09', '2026-05-10T09:00:00+05:30', '2026-05-14T17:00:00+05:30'),
  ('6d656aeb-a843-5bcc-bc6c-fce330b392d6', 'MTS-4004', '8d150242-6b02-552c-a730-8feefe022cf5', 'd521ae5a-24f8-5193-94d1-96b310c4f192', '5ef4b2c3-6bf1-5a97-a64a-42ff807f56fb', 'Outlet temperature deviation', 'Controller outlet temperature differed from the selected setpoint.', 'resolved', 'medium', 'MTC-T12', '2026-05-10T09:00:00+05:30', '2026-05-14T17:00:00+05:30'),
  ('5dd95754-f778-5df0-93e5-be190b28e9e4', 'MTS-4005', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', '3d266db2-4762-5660-a790-9981cee9688f', 'Rotor load above operating threshold', 'Granulator showed rotor-load warning during material processing.', 'resolved', 'medium', 'GR-J09', '2026-05-10T09:00:00+05:30', '2026-05-14T17:00:00+05:30'),
  ('1a095b32-712a-5f19-bb10-7cecabdd64b9', 'MTS-4006', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'dd426f0d-6baa-5693-b32c-405f10de5ad6', 'Airflow feedback below expected range', 'Operator reported DRY-E12 during production; display showed airflow feedback below the configured band.', 'resolved', 'medium', 'DRY-E12', '2026-06-12T09:00:00+05:30', '2026-06-16T17:00:00+05:30'),
  ('b56aca51-ada6-538f-a5db-30438cd110a6', 'MTS-4007', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'a1ac33f9-0a88-5548-b7de-af8c5eacd24b', 'Dew point remains above target', 'Dryer dew point remained above the configured target after regeneration.', 'resolved', 'medium', 'DHD-E11', '2026-06-12T09:00:00+05:30', '2026-06-16T17:00:00+05:30'),
  ('63dc6edd-514d-5ec4-9666-15510c7b15be', 'MTS-4008', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '9a0994b0-664d-59d1-9dcc-d0e604813850', '6d8315fc-6c89-513b-a496-ad47e9d335a1', 'Process water flow feedback low', 'Chiller indicated process-water flow feedback below its configured threshold.', 'resolved', 'medium', 'CHL-F09', '2026-06-12T09:00:00+05:30', '2026-06-16T17:00:00+05:30'),
  ('1acc668c-938d-5972-b3b5-7d880622f85f', 'MTS-4009', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '9a0994b0-664d-59d1-9dcc-d0e604813850', 'b8394d1c-b0e0-5eb8-98d2-25acfc65dfe1', 'Outlet temperature deviation', 'Controller outlet temperature differed from the selected setpoint.', 'resolved', 'medium', 'MTC-T12', '2026-06-12T09:00:00+05:30', '2026-06-16T17:00:00+05:30'),
  ('1af16208-6508-5eab-a7fd-25b79bac94c8', 'MTS-4010', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'c164af90-748a-58b2-8d8f-f4f02d053165', 'Rotor load above operating threshold', 'Granulator showed rotor-load warning during material processing.', 'resolved', 'medium', 'GR-J09', '2026-06-12T09:00:00+05:30', '2026-06-16T17:00:00+05:30'),
  ('f2347664-ac3d-59f9-80a4-16a620ee6950', 'MTS-4011', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', '01c4ed43-1e9c-5e5d-b83d-6096abd6a778', 'Airflow feedback below expected range', 'Operator reported DRY-E12 during production; display showed airflow feedback below the configured band.', 'resolved', 'medium', 'DRY-E12', '2026-07-18T09:00:00+05:30', '2026-07-22T17:00:00+05:30'),
  ('b4c51b92-e1c5-57f7-b4d1-9c8a5bd039cf', 'MTS-4012', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', 'fd382095-2eb4-587b-8b9c-8df493009c10', 'Dew point remains above target', 'Dryer dew point remained above the configured target after regeneration.', 'resolved', 'medium', 'DHD-E11', '2026-07-18T09:00:00+05:30', '2026-07-22T17:00:00+05:30'),
  ('263e8b9f-3579-571d-b53a-26c41d9afbc8', 'MTS-4013', 'bf808da5-976e-5b3d-9426-46d69971fef4', '8c85dd63-4bc3-5963-aa79-d7bde9d8c6b3', '3a52bcf3-9bbc-588d-9c9d-3f8f7b3f4fbd', 'Process water flow feedback low', 'Chiller indicated process-water flow feedback below its configured threshold.', 'resolved', 'medium', 'CHL-F09', '2026-07-18T09:00:00+05:30', '2026-07-22T17:00:00+05:30'),
  ('1d127ebe-5df8-5add-ad85-283131a94c9f', 'MTS-4014', 'bf808da5-976e-5b3d-9426-46d69971fef4', '8c85dd63-4bc3-5963-aa79-d7bde9d8c6b3', '0ca8d4e4-4da8-577a-aaa4-f857d074bcac', 'Outlet temperature deviation', 'Controller outlet temperature differed from the selected setpoint.', 'resolved', 'medium', 'MTC-T12', '2026-07-18T09:00:00+05:30', '2026-07-22T17:00:00+05:30'),
  ('79553a51-54f0-58af-9295-de73f301e925', 'MTS-4015', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', '846fb05a-92d4-5b48-85a1-f8199c69d616', 'Rotor load above operating threshold', 'Granulator showed rotor-load warning during material processing.', 'resolved', 'medium', 'GR-J09', '2026-07-18T09:00:00+05:30', '2026-07-22T17:00:00+05:30'),
  ('2e1d6b50-75a6-52b2-a961-aabf18bd98ac', 'MTS-4016', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'e2bc6988-c5cf-5b53-947d-c8faba176064', 'DRY-220 airflow issue recurred', 'Customer reported a similar airflow symptom after the earlier filter inspection; exact root cause not established.', 'open', 'high', 'DRY-E12', '2026-11-18T09:00:00+05:30', NULL),
  ('1fb93406-2eb9-5736-8099-67fdd166f0e2', 'MTS-4017', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'a1ac33f9-0a88-5548-b7de-af8c5eacd24b', 'Repeated high dew-point alarm', 'DHD-E11 appeared on three operating shifts. Technician has not confirmed probe failure.', 'in_progress', 'high', 'DHD-E11', '2026-10-08T09:00:00+05:30', NULL),
  ('d248ce6f-613e-5618-9ef5-4661f7abc094', 'MTS-4018', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', '846fb05a-92d4-5b48-85a1-f8199c69d616', 'Cutter belt replacement requested', 'Operator requested replacement belt after drive feedback warning; no part substitution authorised.', 'waiting_for_parts', 'medium', 'GR-J02', '2026-11-02T09:00:00+05:30', NULL),
  ('623b3ca1-9b8a-5fd5-bad1-0fd22be7ec8f', 'MTS-4019', '8d150242-6b02-552c-a730-8feefe022cf5', 'd521ae5a-24f8-5193-94d1-96b310c4f192', '4ed92612-12a4-5354-a660-d30678acf559', 'Chiller flow alarm recurring', 'Flow alarm recurred after strainer cleaning; flow switch condition is not yet confirmed.', 'open', 'medium', 'CHL-F09', '2026-12-03T09:00:00+05:30', NULL) ON CONFLICT DO NOTHING;

INSERT INTO service_visits (id, customer_id, machine_id, ticket_id, engineer_name, status, scheduled_at, completed_at, findings, resolution, service_contract_id) VALUES
  ('585ca91c-6dac-5cf5-b0b1-58030d8c9e81', '8d150242-6b02-552c-a730-8feefe022cf5', 'e2bc6988-c5cf-5b53-947d-c8faba176064', '1081b708-cab4-546c-b6f3-45921cc0500c', 'Engineer A. Rao', 'completed', '2025-11-04T10:00:00+05:30', '2025-11-04T15:00:00+05:30', 'Fine polymer dust was observed loading the filter media. Airflow feedback returned to the normal displayed range during the observation period. No sensor fault was demonstrated.', 'Filter media cleaned for inspection; differential pressure monitoring recommended. Permanent root cause not confirmed.', NULL),
  ('e5525081-13f9-5e60-8d13-164e596b9a68', '8d150242-6b02-552c-a730-8feefe022cf5', 'e2bc6988-c5cf-5b53-947d-c8faba176064', '2e1d6b50-75a6-52b2-a961-aabf18bd98ac', 'Engineer S. Iyer', 'completed', '2026-11-20T10:00:00+05:30', '2026-11-20T15:00:00+05:30', 'Filter differential-pressure indicator was above the normal operating band. No electrical panel was opened during the customer-visible checks.', 'Filter element replacement recommended. Airflow sensor replacement was not approved because no sensor fault had been confirmed.', 'f81621be-38de-5d2c-9dc7-888d70cf2f63'),
  ('cdb4d93a-13b2-510f-b2c4-8f4aa29d579c', '8d150242-6b02-552c-a730-8feefe022cf5', 'e68c2522-b30d-547d-aa25-d9d939002c2e', '4ba112cc-51bf-5a74-b430-e31a50eb1603', 'Engineer N. Mehta', 'completed', '2026-05-16T10:00:00+05:30', '2026-05-16T15:00:00+05:30', 'Dew-point log showed recovery delay after regeneration. Probe reading was intermittent during the recorded sample; no probe replacement was performed.', 'Recorded regeneration profile and recommended follow-up trend capture.', '84fefb15-74b3-5e34-af61-3571f4a1f297'),
  ('a9f816d9-8381-5179-ae16-45fef977f2f0', '8d150242-6b02-552c-a730-8feefe022cf5', '4ed92612-12a4-5354-a660-d30678acf559', '1f042740-36b4-54b9-8ddc-16768960bdf1', 'Engineer P. Das', 'completed', '2026-05-18T10:00:00+05:30', '2026-05-18T15:00:00+05:30', 'Strainer contained process residue. Flow feedback improved after the authorised external strainer inspection; pump failure was not established.', 'Strainer serviced; monitor flow feedback and raise a follow-up request if CHL-F09 recurs.', '2ed7bf19-c195-59f3-8476-51b3c4c1bbaf'),
  ('a658262d-f5c0-51d2-8ba6-2788f6543e81', '8d150242-6b02-552c-a730-8feefe022cf5', '5ef4b2c3-6bf1-5a97-a64a-42ff807f56fb', '6d656aeb-a843-5bcc-bc6c-fce330b392d6', 'Engineer R. Khan', 'completed', '2026-05-20T10:00:00+05:30', '2026-05-20T15:00:00+05:30', 'Controller log showed outlet temperature deviation. Control valve response was within the recorded test range; further trend monitoring recommended.', 'Setpoint and trend history recorded; no component replacement authorised.', NULL),
  ('eb087311-b314-543b-85ba-7c44aee69d7e', '8d150242-6b02-552c-a730-8feefe022cf5', '3d266db2-4762-5660-a790-9981cee9688f', '5dd95754-f778-5df0-93e5-be190b28e9e4', 'Engineer V. Shah', 'completed', '2026-05-22T10:00:00+05:30', '2026-05-22T15:00:00+05:30', 'Drive belt wear was visible during the stopped-machine inspection. Rotor bearing failure was not established.', 'Belt wear documented; replacement requires correct part confirmation and approved order.', NULL),
  ('70a2f936-6c5c-5486-9d94-e34141ef42df', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'dd426f0d-6baa-5693-b32c-405f10de5ad6', '1a095b32-712a-5f19-bb10-7cecabdd64b9', 'Engineer S. Iyer', 'completed', '2026-06-16T10:00:00+05:30', '2026-06-16T15:00:00+05:30', 'No abnormal condition was reproduced during the visit.', 'Inspection completed.', NULL),
  ('561914d1-cd46-597b-9a55-babf2c482891', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'a1ac33f9-0a88-5548-b7de-af8c5eacd24b', 'b56aca51-ada6-538f-a5db-30438cd110a6', 'Engineer N. Mehta', 'completed', '2026-06-18T10:00:00+05:30', '2026-06-18T15:00:00+05:30', 'Dew-point log showed recovery delay after regeneration. Probe reading was intermittent during the recorded sample; no probe replacement was performed.', 'Recorded regeneration profile and recommended follow-up trend capture.', 'e437b601-d3f4-5039-8a76-e331dbc336b0'),
  ('7a6223a3-4291-5367-ae03-708f13bc623a', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '6d8315fc-6c89-513b-a496-ad47e9d335a1', '63dc6edd-514d-5ec4-9666-15510c7b15be', 'Engineer P. Das', 'completed', '2026-06-20T10:00:00+05:30', '2026-06-20T15:00:00+05:30', 'Strainer contained process residue. Flow feedback improved after the authorised external strainer inspection; pump failure was not established.', 'Strainer serviced; monitor flow feedback and raise a follow-up request if CHL-F09 recurs.', NULL),
  ('9071d58b-6d7b-5455-b2ab-f4956bf41331', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'b8394d1c-b0e0-5eb8-98d2-25acfc65dfe1', '1acc668c-938d-5972-b3b5-7d880622f85f', 'Engineer R. Khan', 'completed', '2026-06-22T10:00:00+05:30', '2026-06-22T15:00:00+05:30', 'Controller log showed outlet temperature deviation. Control valve response was within the recorded test range; further trend monitoring recommended.', 'Setpoint and trend history recorded; no component replacement authorised.', '504c46a7-7c7b-5018-baa4-fc1dee5a6994'),
  ('011022a7-3ed7-537f-bcc4-a153c949d736', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'c164af90-748a-58b2-8d8f-f4f02d053165', '1af16208-6508-5eab-a7fd-25b79bac94c8', 'Engineer V. Shah', 'completed', '2026-06-24T10:00:00+05:30', '2026-06-24T15:00:00+05:30', 'Drive belt wear was visible during the stopped-machine inspection. Rotor bearing failure was not established.', 'Belt wear documented; replacement requires correct part confirmation and approved order.', NULL),
  ('dde02a36-a4ad-59c2-aec0-74cd2aefee15', 'bf808da5-976e-5b3d-9426-46d69971fef4', '01c4ed43-1e9c-5e5d-b83d-6096abd6a778', 'f2347664-ac3d-59f9-80a4-16a620ee6950', 'Engineer S. Iyer', 'completed', '2026-07-22T10:00:00+05:30', '2026-07-22T15:00:00+05:30', 'No abnormal condition was reproduced during the visit.', 'Inspection completed.', 'e4865131-283a-57d4-b3d0-108e00f8f76c'),
  ('4c0944ae-f355-53e2-b45c-0958753a2961', 'bf808da5-976e-5b3d-9426-46d69971fef4', 'fd382095-2eb4-587b-8b9c-8df493009c10', 'b4c51b92-e1c5-57f7-b4d1-9c8a5bd039cf', 'Engineer N. Mehta', 'completed', '2026-07-24T10:00:00+05:30', '2026-07-24T15:00:00+05:30', 'Dew-point log showed recovery delay after regeneration. Probe reading was intermittent during the recorded sample; no probe replacement was performed.', 'Recorded regeneration profile and recommended follow-up trend capture.', NULL),
  ('1f3dfe76-2178-52ca-b3a0-12de932d6ab1', 'bf808da5-976e-5b3d-9426-46d69971fef4', '3a52bcf3-9bbc-588d-9c9d-3f8f7b3f4fbd', '263e8b9f-3579-571d-b53a-26c41d9afbc8', 'Engineer P. Das', 'completed', '2026-07-26T10:00:00+05:30', '2026-07-26T15:00:00+05:30', 'Strainer contained process residue. Flow feedback improved after the authorised external strainer inspection; pump failure was not established.', 'Strainer serviced; monitor flow feedback and raise a follow-up request if CHL-F09 recurs.', NULL),
  ('46cc8cf9-73ce-5f41-96d9-6a908848755d', 'bf808da5-976e-5b3d-9426-46d69971fef4', '0ca8d4e4-4da8-577a-aaa4-f857d074bcac', '1d127ebe-5df8-5add-ad85-283131a94c9f', 'Engineer R. Khan', 'completed', '2026-07-28T10:00:00+05:30', '2026-07-28T15:00:00+05:30', 'Controller log showed outlet temperature deviation. Control valve response was within the recorded test range; further trend monitoring recommended.', 'Setpoint and trend history recorded; no component replacement authorised.', NULL),
  ('c7743ed9-6b53-5c24-ae98-1c71c88de0da', 'bf808da5-976e-5b3d-9426-46d69971fef4', '846fb05a-92d4-5b48-85a1-f8199c69d616', '79553a51-54f0-58af-9295-de73f301e925', 'Engineer V. Shah', 'completed', '2026-07-30T10:00:00+05:30', '2026-07-30T15:00:00+05:30', 'Drive belt wear was visible during the stopped-machine inspection. Rotor bearing failure was not established.', 'Belt wear documented; replacement requires correct part confirmation and approved order.', '6afe99a7-5356-54df-b1ea-b19b1ee40896'),
  ('0db495cc-99cb-5631-bc2f-c978f6e29bee', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'a1ac33f9-0a88-5548-b7de-af8c5eacd24b', '1fb93406-2eb9-5736-8099-67fdd166f0e2', 'Engineer N. Mehta', 'completed', '2026-10-10T10:00:00+05:30', '2026-10-10T15:00:00+05:30', 'Trend export showed dew point rising after regeneration on two cycles. The operator suspected the probe; technician recorded probe readings as intermittent but did not confirm probe failure.', 'Capture a complete regeneration trend and inspect the probe connection through authorised service procedure.', 'e437b601-d3f4-5039-8a76-e331dbc336b0'),
  ('d4240923-c5ce-536f-bd44-453e0212a507', '8d150242-6b02-552c-a730-8feefe022cf5', '4ed92612-12a4-5354-a660-d30678acf559', '623b3ca1-9b8a-5fd5-bad1-0fd22be7ec8f', 'Engineer P. Das', 'completed', '2026-12-05T10:00:00+05:30', '2026-12-05T15:00:00+05:30', 'Flow alarm returned after strainer cleaning. No pump failure test was completed and the flow switch was not replaced.', 'Escalate for a controlled flow-switch diagnostic at next service visit.', '2ed7bf19-c195-59f3-8476-51b3c4c1bbaf') ON CONFLICT DO NOTHING;


INSERT INTO parts_orders (id, customer_id, plant_id, machine_id, contact_id, order_number, status, ordered_at, expected_delivery_at, dispatched_at, delivered_at, shipping_carrier, tracking_number, notes) VALUES
  ('ec97bd41-5314-5239-a818-d6391c13c9c6', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'e2bc6988-c5cf-5b53-947d-c8faba176064', '29a77e06-130c-567f-bc5d-7cafe6249486', 'GFC-PO-26041', 'processing', '2026-11-21', '2026-12-30', NULL, NULL, NULL, NULL, 'Customer requested two filter elements. Order is being processed; no dispatch event recorded.'),
  ('5a790fe3-b6b5-5589-9f8c-c785625e15b0', '8d150242-6b02-552c-a730-8feefe022cf5', 'd521ae5a-24f8-5193-94d1-96b310c4f192', '4ed92612-12a4-5354-a660-d30678acf559', '29a77e06-130c-567f-bc5d-7cafe6249486', 'GFC-PO-26017', 'delivered', '2026-05-17', '2026-05-24', '2026-05-20', '2026-05-23', 'BlueDart', 'BD-GFC-26017', 'Delivered to Haridwar receiving bay.'),
  ('bbc4c40c-9d5d-545e-ae17-41e3a7401bdd', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'a1ac33f9-0a88-5548-b7de-af8c5eacd24b', 'f960dc83-3ccd-5d90-a86d-e729ae0e0a53', 'HFP-PO-26019', 'delayed', '2026-10-12', '2026-10-25', NULL, NULL, NULL, NULL, 'Supplier confirmation pending. No dispatch scan exists.'),
  ('a50ea7d0-9c11-501c-9e99-28cb5d0e3760', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'c164af90-748a-58b2-8d8f-f4f02d053165', 'f960dc83-3ccd-5d90-a86d-e729ae0e0a53', 'HFP-PO-26004', 'dispatched', '2026-08-02', '2026-08-09', '2026-08-05', NULL, 'Jaipurvery', 'DL-HFP-26004', 'Carrier scan recorded; delivery not yet confirmed.'),
  ('e4feee7a-65a5-550f-81dd-1cf4308d1337', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', '846fb05a-92d4-5b48-85a1-f8199c69d616', 'f5529eae-489f-5b89-bd96-f494d4e561a0', 'MTP-PO-26102', 'awaiting_approval', '2026-11-03', '2026-11-18', NULL, NULL, NULL, NULL, 'Awaiting procurement approval. A depot stock transfer has not been authorised.'),
  ('c8ee46a3-b0ce-5338-8118-2f99b17aa6a8', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', '846fb05a-92d4-5b48-85a1-f8199c69d616', 'f5529eae-489f-5b89-bd96-f494d4e561a0', 'MTP-PO-26055', 'delivered', '2026-07-01', '2026-07-08', '2026-07-03', '2026-07-06', 'BlueDart', 'BD-MTP-26055', 'Delivered; signed receipt recorded.'),
  ('b5e1632e-baa4-5e03-b56a-ef79ff867012', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', 'e68c2522-b30d-547d-aa25-d9d939002c2e', '29a77e06-130c-567f-bc5d-7cafe6249486', 'GFC-PO-26009', 'dispatched', '2026-09-03', '2026-09-12', '2026-09-07', NULL, 'Jaipurvery', 'DL-GFC-26009', 'Carrier pickup confirmed; delivery pending confirmation.'),
  ('f93bb573-fe95-5c2b-8bfa-febc4e6dc09a', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '9a0994b0-664d-59d1-9dcc-d0e604813850', 'b8394d1c-b0e0-5eb8-98d2-25acfc65dfe1', 'f960dc83-3ccd-5d90-a86d-e729ae0e0a53', 'HFP-PO-26025', 'delivered', '2026-12-01', '2026-12-08', '2026-12-04', '2026-12-07', 'BlueDart', 'BD-HFP-26025', 'Delivered to Jaipur stores.'),
  ('d7928efa-4047-54cb-be68-2515b5291a6e', 'bf808da5-976e-5b3d-9426-46d69971fef4', '8c85dd63-4bc3-5963-aa79-d7bde9d8c6b3', '3a52bcf3-9bbc-588d-9c9d-3f8f7b3f4fbd', 'f5529eae-489f-5b89-bd96-f494d4e561a0', 'MTP-PO-26033', 'processing', '2026-10-10', '2026-12-29', NULL, NULL, NULL, NULL, 'Processing at supplier. No dispatch confirmation.'),
  ('bbf91b5b-deaa-5b45-88c1-a6dffa4c9dde', '8d150242-6b02-552c-a730-8feefe022cf5', 'eb5374fa-6c15-5990-84ec-12f9acc5f5e8', '3d266db2-4762-5660-a790-9981cee9688f', '29a77e06-130c-567f-bc5d-7cafe6249486', 'GFC-PO-25991', 'delivered', '2025-11-08', '2025-11-15', '2025-11-12', '2025-11-14', 'BlueDart', 'BD-GFC-25991', 'Delivered and signed by stores.'),
  ('38282405-4110-560c-8588-663856c1913b', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', 'd8333f57-3f93-5b1d-939c-96d2d12d3177', 'dd426f0d-6baa-5693-b32c-405f10de5ad6', 'f960dc83-3ccd-5d90-a86d-e729ae0e0a53', 'HFP-PO-26038', 'cancelled', '2026-11-11', '2026-11-20', NULL, NULL, NULL, NULL, 'Cancelled by customer before dispatch.'),
  ('891c5b1c-0fd8-5f24-a770-d93b155abebb', 'bf808da5-976e-5b3d-9426-46d69971fef4', '2540d70a-f63f-5866-98e8-5a1f3be98651', 'fd382095-2eb4-587b-8b9c-8df493009c10', 'f5529eae-489f-5b89-bd96-f494d4e561a0', 'MTP-PO-26012', 'delayed', '2026-08-14', '2026-08-28', NULL, NULL, NULL, NULL, 'Supplier lead time extended; new delivery date not confirmed.') ON CONFLICT DO NOTHING;


INSERT INTO parts_order_items (id, order_id, spare_part_id, quantity, unit_price, line_status) VALUES
  ('ff9313c2-788a-56a7-85c2-1fc5772eca23', 'ec97bd41-5314-5239-a818-d6391c13c9c6', '7c4bedf8-f2d0-51f8-8ce1-5dd53e7ffdca', 2, 4200, 'processing'),
  ('9cff8c3c-4b36-5c3d-a9c0-20c91eb9d231', '5a790fe3-b6b5-5589-9f8c-c785625e15b0', '0b54a1c4-250a-5cf7-8c1c-f132b937da08', 2, 1800, 'delivered'),
  ('2efb0fa6-74a7-5199-bba3-03e64bc54bea', 'bbc4c40c-9d5d-545e-ae17-41e3a7401bdd', 'e05bb690-13f9-5c85-86b2-bd08d803dff0', 1, 11200, 'processing'),
  ('52d106f8-20dd-59c8-a2d5-222feda289a8', 'a50ea7d0-9c11-501c-9e99-28cb5d0e3760', 'd84bb23e-0319-56b0-a6ca-73a055f98748', 1, 4900, 'dispatched'),
  ('1fe6bd3d-0125-5071-9911-03f42cc86eb0', 'e4feee7a-65a5-550f-81dd-1cf4308d1337', 'd84bb23e-0319-56b0-a6ca-73a055f98748', 2, 4900, 'processing'),
  ('8d9d0f94-4934-52ae-9faa-d5b4896caeee', 'c8ee46a3-b0ce-5338-8118-2f99b17aa6a8', 'aa0d3a2b-c473-5100-bcf5-7a9631b382fd', 1, 26500, 'delivered'),
  ('adc0502b-83f2-58f0-8978-9d7025744fc5', 'b5e1632e-baa4-5e03-b56a-ef79ff867012', '1de98d0f-1efb-5f8b-b05d-1588dc18ab65', 1, 3900, 'dispatched'),
  ('cccf64c9-0c02-5c76-b69e-bcf8d3012127', 'f93bb573-fe95-5c2b-8bfa-febc4e6dc09a', 'd751976d-5bc4-55f6-ad47-8fcf55a3cc29', 1, 6400, 'delivered'),
  ('097f047e-9ed1-5066-863a-5a6cf6e8ddf5', 'd7928efa-4047-54cb-be68-2515b5291a6e', '17dd2b8b-f251-5c6d-850a-9c5f77780073', 2, 5600, 'processing'),
  ('2f02c0d6-f1f9-5cd7-ba4b-fe24a64de407', 'bbf91b5b-deaa-5b45-88c1-a6dffa4c9dde', 'd01d1ba8-0221-5892-b591-6681aaca7c9a', 1, 13800, 'delivered'),
  ('318f36bd-283c-52bc-82bb-e2356f14b42b', '38282405-4110-560c-8588-663856c1913b', '6cc1b383-b5b8-5157-ba8e-eacdd0ea7e14', 1, 8700, 'processing'),
  ('04fa8017-3a3e-5f37-8aac-bf3741a0e105', '891c5b1c-0fd8-5f24-a770-d93b155abebb', 'e05bb690-13f9-5c85-86b2-bd08d803dff0', 1, 11200, 'processing') ON CONFLICT DO NOTHING;


INSERT INTO support_interactions (id, customer_id, contact_id, machine_id, ticket_id, channel, subject, body, occurred_at, source_reference, raw_format, metadata) VALUES
  ('deffe61f-b2a4-5c47-be96-a65a0e620d7a', '8d150242-6b02-552c-a730-8feefe022cf5', '284a0bd8-b2e1-5d11-bf6e-07d7f9d0ed3b', 'e2bc6988-c5cf-5b53-947d-c8faba176064', '1081b708-cab4-546c-b6f3-45921cc0500c', 'email', 'greenfield dry220 email thread', '# Greenfield DRY-220 Email Thread
Source document ID: HIST-GFC-DRY-EMAIL-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Email thread — November 3 to November 7, 2025

From: production.supervisor@greenfield.example.test
To: matsui.support@example.test
Subject: DRY-220 airflow warning

3 November 2025, 09:12 IST:
Our DRY-220 at Vadodara Plant displayed DRY-E12 during a production shift. The airflow feedback value was below the normal band. We have not opened the machine.

4 November 2025, 16:40 IST:
Following the engineer visit, the filter media was cleaned. The displayed airflow feedback returned to the normal range during the observation period.

7 November 2025, 08:55 IST:
The operator noticed a similar airflow symptom again. The operator did not record a confirmed error code. This message does not establish that the same fault recurred or that the sensor failed.
', '2026-01-01T12:00:00+05:30', 'HIST-GFC-DRY-EMAIL-001', 'markdown', '{"documentName": "greenfield_dry220_email_thread.md", "documentType": "historical_email", "machineModel": "DRY-220"}'),
  ('96193e88-1f8d-5700-ada4-33596b4ddf5d', '8d150242-6b02-552c-a730-8feefe022cf5', '284a0bd8-b2e1-5d11-bf6e-07d7f9d0ed3b', 'e2bc6988-c5cf-5b53-947d-c8faba176064', '1081b708-cab4-546c-b6f3-45921cc0500c', 'service_report', 'greenfield dry220 service report', '# Greenfield DRY-220 Service Report
Source document ID: HIST-GFC-DRY-SERVICE-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Engineer visit — 4 November 2025

Machine: GFC-DRY-101 (DRY-220)
Ticket: MTS-4001
Engineer: A. Rao

Observation:
Fine polymer dust was present on the filter media. The filter was cleaned for inspection. Airflow feedback returned to its normal displayed range during the observation period.

Evidence boundary:
No airflow-sensor fault was demonstrated. No permanent root cause was established. The report recommends recording filter differential pressure on a follow-up visit.
', '2026-01-01T12:00:00+05:30', 'HIST-GFC-DRY-SERVICE-001', 'markdown', '{"documentName": "greenfield_dry220_service_report.md", "documentType": "historical_service_report", "machineModel": "DRY-220"}'),
  ('1a37ebe8-da50-5caf-ad70-a4a77eb67f3c', '8d150242-6b02-552c-a730-8feefe022cf5', '284a0bd8-b2e1-5d11-bf6e-07d7f9d0ed3b', '4ed92612-12a4-5354-a660-d30678acf559', '623b3ca1-9b8a-5fd5-bad1-0fd22be7ec8f', 'email', 'greenfield chl095 email thread', '# Greenfield Mcu075 Email Thread
Source document ID: HIST-GFC-CHL-EMAIL-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Email thread — December 3 to December 5, 2026

From: utilities.lead@greenfield.example.test
Subject: CHL-095 flow feedback warning

3 December 2026:
The CHL-095 at Haridwar displayed CHL-F09 again after an earlier strainer inspection. The operator believes the pump may be failing, but no pump test was performed.

5 December 2026:
The engineer recorded that the flow warning returned after strainer cleaning. The flow switch was not replaced and pump failure was not established. A controlled flow-switch diagnostic was recommended.
', '2026-12-03T12:00:00+05:30', 'HIST-GFC-CHL-EMAIL-001', 'markdown', '{"documentName": "greenfield_chl095_email_thread.md", "documentType": "historical_email", "machineModel": "CHL-095"}'),
  ('03c566b1-d20b-5a6d-8012-eafe19b382d1', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '95a23b9e-d7b1-5157-a36d-3e232094c19c', 'a1ac33f9-0a88-5548-b7de-af8c5eacd24b', 'b56aca51-ada6-538f-a5db-30438cd110a6', 'email', 'horizon dhd170 email thread', '# Horizon DHD-170 Email Thread
Source document ID: HIST-HFP-DHD-EMAIL-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Email thread — October 8 to October 11, 2026

From: plant.maintenance@horizon.example.test
Subject: DHD-170 high dew point

8 October:
The DHD-170 at Bhiwadi recorded DHD-E11 on three shifts. An operator suspected the dew-point probe.

10 October:
The engineer reviewed two regeneration cycles. Dew point remained above target after regeneration. Probe readings were intermittent in the captured sample, but the probe was not declared failed.

11 October:
Support requested a complete regeneration trend before authorising component replacement.
', '2026-10-08T12:00:00+05:30', 'HIST-HFP-DHD-EMAIL-001', 'markdown', '{"documentName": "horizon_dhd170_email_thread.md", "documentType": "historical_email", "machineModel": "DHD-170"}'),
  ('b8f20324-2e3b-5724-8eac-44214241cb5e', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '95a23b9e-d7b1-5157-a36d-3e232094c19c', 'a1ac33f9-0a88-5548-b7de-af8c5eacd24b', 'b56aca51-ada6-538f-a5db-30438cd110a6', 'email', 'horizon dhd170 duplicate message', '# Horizon DHD-170 Duplicate Message
Source document ID: HIST-HFP-DHD-DUP-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Forwarded copy — October 8, 2026

Forwarded by the shift coordinator:
The DHD-170 at Bhiwadi recorded DHD-E11 on three shifts. The operator suspected the dew-point probe.

This is a forwarded copy of the 8 October message in horizon_dhd170_email_thread.md, not a separate incident or a new machine event.
', '2026-10-08T12:00:00+05:30', 'HIST-HFP-DHD-DUP-001', 'markdown', '{"documentName": "horizon_dhd170_duplicate_message.md", "documentType": "historical_email", "machineModel": "DHD-170"}'),
  ('71cd0cae-90c5-5a3b-9ea0-d2a035402c80', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '95a23b9e-d7b1-5157-a36d-3e232094c19c', 'c164af90-748a-58b2-8d8f-f4f02d053165', '1af16208-6508-5eab-a7fd-25b79bac94c8', 'service_report', 'horizon gr420 service report', '# Horizon GR-420 Service Report
Source document ID: HIST-HFP-GR-SERVICE-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Service visit — June 2026

Machine: HFP-GR-205
The engineer inspected the stopped machine after a GR-J09 high rotor-load alert. Cutter-belt wear was visible. The report did not establish a rotor-bearing failure. The machine remained under observation pending a correctly identified belt replacement.
', '2026-06-16T12:00:00+05:30', 'HIST-HFP-GR-SERVICE-001', 'markdown', '{"documentName": "horizon_gr420_service_report.md", "documentType": "historical_service_report", "machineModel": "GR-420"}'),
  ('f7b78297-3bcc-5c0a-af40-08b9dd2f0490', 'bf808da5-976e-5b3d-9426-46d69971fef4', 'e3d206d7-f7eb-54b1-be83-b9d0fb8346e7', '846fb05a-92d4-5b48-85a1-f8199c69d616', NULL, 'email', 'meridian gr420 parts email thread', '# Meridian GR-420 Parts Email Thread
Source document ID: HIST-MTP-GR-ORDER-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Email thread — November 2 to November 4, 2026

From: procurement@meridian.example.test
Subject: GR-420 cutter belt order

2 November:
Please arrange two BLT-GR-61 cutter drive belts for machine MTP-GR-305. The machine is waiting for parts.

3 November:
Support confirmed that BLT-GR-61 is listed as compatible with GR-420. The order MTP-PO-26102 is awaiting procurement approval.

4 November:
The service desk noted stock at the West Service Depot. No inter-depot transfer or dispatch was authorised. The customer must approve the order and any applicable transfer process.
', '2026-11-02T12:00:00+05:30', 'HIST-MTP-GR-ORDER-001', 'markdown', '{"documentName": "meridian_gr420_parts_email_thread.md", "documentType": "historical_email", "machineModel": "GR-420"}'),
  ('9c77e708-8d03-5b64-9d47-6e49ec8ce83a', 'bf808da5-976e-5b3d-9426-46d69971fef4', 'e3d206d7-f7eb-54b1-be83-b9d0fb8346e7', '3a52bcf3-9bbc-588d-9c9d-3f8f7b3f4fbd', '263e8b9f-3579-571d-b53a-26c41d9afbc8', 'service_report', 'meridian chl095 service report', '# Meridian Mcu075 Service Report
Source document ID: HIST-MTP-CHL-SERVICE-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Service visit — July 2026

Machine: MTP-CHL-303
The engineer found process residue in the external strainer. Flow feedback improved after the authorised strainer inspection. The report does not confirm a pump failure or flow-switch failure. A later controlled test is required if CHL-F09 returns.
', '2026-07-22T12:00:00+05:30', 'HIST-MTP-CHL-SERVICE-001', 'markdown', '{"documentName": "meridian_chl095_service_report.md", "documentType": "historical_service_report", "machineModel": "CHL-095"}'),
  ('0615620d-f9f8-563b-9863-054ed3fce8ef', 'bf808da5-976e-5b3d-9426-46d69971fef4', 'e3d206d7-f7eb-54b1-be83-b9d0fb8346e7', '0ca8d4e4-4da8-577a-aaa4-f857d074bcac', '1d127ebe-5df8-5add-ad85-283131a94c9f', 'email', 'meridian mtc110 email thread', '# Meridian MTC-110 Email Thread
Source document ID: HIST-MTP-MTC-EMAIL-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Email thread — September 2026

The operator reported MTC-T12 on MTP-MTC-304. The displayed outlet temperature deviated from the selected setpoint. The operator believed the control valve had failed, but no valve test was performed.

The service desk requested the setpoint, outlet and return temperature readings before a technician visit. The email does not confirm a component failure.
', '2026-09-12T12:00:00+05:30', 'HIST-MTP-MTC-EMAIL-001', 'markdown', '{"documentName": "meridian_mtc110_email_thread.md", "documentType": "historical_email", "machineModel": "MTC-110"}'),
  ('bb38840d-bcac-586b-9032-27cfd822aae8', '8d150242-6b02-552c-a730-8feefe022cf5', '284a0bd8-b2e1-5d11-bf6e-07d7f9d0ed3b', 'e2bc6988-c5cf-5b53-947d-c8faba176064', NULL, 'email', 'greenfield parts order followup', '# Greenfield Parts Order Followup
Source document ID: HIST-GFC-ORDER-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Order follow-up — November 2026

The customer asked whether GFC-PO-26041 had shipped. The order record remains in processing with an expected delivery date of 30 December 2026. No dispatch timestamp, carrier or tracking number is recorded. Support must not describe the order as dispatched.
', '2026-11-23T12:00:00+05:30', 'HIST-GFC-ORDER-001', 'markdown', '{"documentName": "greenfield_parts_order_followup.md", "documentType": "historical_email", "machineModel": "DRY-220"}'),
  ('95760ff4-ba8f-513b-a874-8b9bc67db41f', '70ddaeaf-69d5-5081-a5ce-5091fcd9b7e6', '95a23b9e-d7b1-5157-a36d-3e232094c19c', 'dd426f0d-6baa-5693-b32c-405f10de5ad6', NULL, 'email', 'horizon dry220 email thread', '# Horizon Mdx120 Email Thread
Source document ID: HIST-HFP-DRY-EMAIL-001
Synthetic Matsui customer-environment record. All company names, machine records, dates, error codes and events in this document are fictional.

## Email — August 2026

Horizon reported DRY-E12 on HFP-DRY-201. The message contains the error code but no airflow readings, filter differential-pressure measurement or engineer confirmation. It should not be treated as proof that the Greenfield incident had the same root cause.
', '2026-08-12T12:00:00+05:30', 'HIST-HFP-DRY-EMAIL-001', 'markdown', '{"documentName": "horizon_dry220_email_thread.md", "documentType": "historical_email", "machineModel": "DRY-220"}') ON CONFLICT DO NOTHING;


COMMIT;
